"""Run VisionProctor on a candidate's LiveKit camera track inside the agent."""

from __future__ import annotations

import asyncio
import json
import logging
import os
import time
from collections.abc import Callable

import numpy as np
from livekit import rtc

from .monitor import ProctorEvent, VisionProctor

logger = logging.getLogger("video-proctor")

ANALYSIS_FPS = 5  # head pose doesn't need 30 fps; keeps CPU low
DEBUG_POSE = os.getenv("PROCTOR_DEBUG") == "1"  # log state/yaw/pitch once a second


async def watch_track(
    room: rtc.Room,
    track: rtc.RemoteVideoTrack,
    proctor: VisionProctor,
    on_event: Callable[[ProctorEvent], None] | None = None,
) -> None:
    """Analyse frames from `track` until it ends; publishes events on topic 'proctoring'."""
    stream = rtc.VideoStream(track, format=rtc.VideoBufferType.BGRA)
    min_gap = 1.0 / ANALYSIS_FPS
    last = 0.0
    size = None
    last_debug = 0.0
    try:
        async for ev in stream:
            now = time.time()
            if now - last < min_gap:
                continue
            last = now
            f = ev.frame
            if f.width < 64 or f.height < 64:  # placeholder frames on (un)publish
                continue
            # rtc.VideoFrame copies BGRA as packed width*height*4 bytes (stride
            # is always width*4), so a plain reshape is safe.
            bgra = np.frombuffer(f.data, dtype=np.uint8).reshape(f.height, f.width, 4)
            bgr = np.ascontiguousarray(bgra[:, :, :3])
            if (f.width, f.height) != size:
                size = (f.width, f.height)
                logger.info("Video proctoring receiving %dx%d frames", *size)
            # Detection is CPU-bound; keep it off the event loop.
            had_baseline = proctor.baseline is not None
            r, events = await asyncio.to_thread(proctor.process, bgr, now)
            if not had_baseline and proctor.baseline is not None:
                logger.info("Video proctoring calibrated: baseline yaw/pitch %.2f/%.2f", *proctor.baseline)
            if DEBUG_POSE and now - last_debug >= 1.0:
                last_debug = now
                logger.debug(
                    "pose %s faces=%d yaw=%s pitch=%s", r.state, len(r.faces),
                    None if r.yaw is None else f"{r.yaw:+.2f}",
                    None if r.pitch is None else f"{r.pitch:+.2f}",
                )
            for e in events:
                logger.info(
                    "PROCTOR FLAG %-7s %s%s%s",
                    e.phase.upper(),
                    e.kind,
                    f" ({e.detail})" if e.detail else "",
                    f" after {e.duration:.1f}s" if e.phase == "end" else "",
                )
                if on_event:
                    on_event(e)
                payload = json.dumps({"type": "proctoring", **e.to_dict()})
                await room.local_participant.publish_data(payload, topic="proctoring")
    finally:
        proctor.close(time.time())
        await stream.aclose()


async def start_video_proctoring(
    room: rtc.Room,
    is_candidate: Callable[[rtc.RemoteParticipant], bool],
    on_event: Callable[[ProctorEvent], None] | None = None,
) -> VisionProctor:
    """Attach to the candidate's camera whenever it's (re)published. Returns the
    proctor so the caller can read `.summary()` at the end of the interview."""
    # Loading the ONNX model takes ~1s; keep it off the agent's event loop.
    proctor = await asyncio.to_thread(VisionProctor)
    tasks: set[asyncio.Task] = set()

    def maybe_watch(track: rtc.Track, pub: rtc.RemoteTrackPublication, p: rtc.RemoteParticipant):
        if pub.source != rtc.TrackSource.SOURCE_CAMERA or not is_candidate(p):
            return
        logger.info(
            "Video proctoring attached to %s camera (%s)", p.identity, pub.sid
        )
        # Simulcast otherwise tends to hand the agent the 240x180 layer, which is
        # too coarse for reliable landmarks.
        if pub.simulcasted:
            pub.set_video_quality(rtc.VideoQuality.VIDEO_QUALITY_HIGH)
        t = asyncio.create_task(watch_track(room, track, proctor, on_event))
        tasks.add(t)
        t.add_done_callback(tasks.discard)

    room.on("track_subscribed", maybe_watch)
    for p in room.remote_participants.values():
        for pub in p.track_publications.values():
            if pub.track and pub.kind == rtc.TrackKind.KIND_VIDEO:
                maybe_watch(pub.track, pub, p)
    return proctor
