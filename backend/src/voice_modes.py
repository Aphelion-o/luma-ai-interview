"""Interviewer voice modes for A/B testing.

- ``gemini`` (default): Gemini Live native audio, unchanged from before.
- ``elevenlabs`` / ``cartesia``: cascade of Deepgram STT -> Gemini text LLM ->
  external TTS, wrapped in ``tts.FallbackAdapter``.

Gemini "half-cascade" (``modalities=[TEXT]`` + external TTS) is not offered:
the Live models available to us (``gemini-2.5-flash-native-audio-preview-12-2025``,
``gemini-3.8-live``) reject TEXT output with a 1007 error, and the older
half-cascade Live models are gone.
"""

import asyncio
import logging
import os
import statistics
import time
from collections.abc import Callable

import httpx
from google.genai import types
from livekit import agents, rtc
from livekit.agents import (
    AgentSession,
    AgentStateChangedEvent,
    TurnHandlingOptions,
    inference,
    tts,
)

# LiveKit plugins must be imported on the main thread, so not lazily per job.
from livekit.plugins import cartesia, deepgram, elevenlabs, google, silero

logger = logging.getLogger("ai-interviewer.voice")

GEMINI = "gemini"
CASCADE_MODES = ("elevenlabs", "cartesia")
VOICE_MODES = (GEMINI, *CASCADE_MODES)

SAMPLE_RATE = 24000  # Gemini Live's output rate; keeps the avatar input uniform


def _has(var: str) -> bool:
    return bool(os.getenv(var, "").strip())


# One cheap authenticated GET per provider, to catch bad or revoked keys before
# the session starts (a 401 from Deepgram mid-session ends the interview).
_KEY_CHECKS = {
    "deepgram": (
        "DEEPGRAM_API_KEY",
        "https://api.deepgram.com/v1/projects",
        lambda k: {"Authorization": f"Token {k}"},
    ),
    "elevenlabs": (
        "ELEVEN_API_KEY",
        "https://api.elevenlabs.io/v1/models",
        lambda k: {"xi-api-key": k},
    ),
    "cartesia": (
        "CARTESIA_API_KEY",
        "https://api.cartesia.ai/voices?limit=1",
        lambda k: {"X-API-Key": k, "Cartesia-Version": "2025-04-16"},
    ),
}


async def _working_providers() -> set[str]:
    """Providers whose key is set and accepted (checked in parallel, ~3s max)."""
    present = {n: c for n, c in _KEY_CHECKS.items() if _has(c[0])}

    async def check(client: httpx.AsyncClient, name: str) -> tuple[str, str | None]:
        env, url, headers = present[name]
        try:
            r = await client.get(url, headers=headers(os.environ[env].strip()))
        except httpx.HTTPError as e:
            return name, f"{env} check failed: {type(e).__name__}"
        return name, None if r.is_success else f"{env} rejected (HTTP {r.status_code})"

    async with httpx.AsyncClient(timeout=3.0) as client:
        results = await asyncio.gather(*(check(client, n) for n in present))
    for _, problem in results:
        if problem:
            logger.warning("Voice preflight: %s", problem)
    return {name for name, problem in results if not problem}


async def resolve_voice_mode(requested: str | None) -> tuple[str, set[str]]:
    """Pick the session's voice mode: per-session request, then VOICE_MODE env.

    Returns (mode, TTS providers with working keys). Falls back to ``gemini``
    with a warning on unknown values or missing/rejected keys, so a demo never
    breaks because a key isn't configured.
    """
    source = "participant metadata" if requested else "VOICE_MODE env"
    mode = (requested or os.getenv("VOICE_MODE") or GEMINI).strip().lower()
    if mode not in VOICE_MODES:
        logger.warning(
            "Unknown voice mode %r from %s; using %r. Valid: %s",
            mode, source, GEMINI, ", ".join(VOICE_MODES),
        )
        return GEMINI, set()
    if mode == GEMINI:
        return GEMINI, set()

    needed = ("deepgram", mode)
    missing = [_KEY_CHECKS[n][0] for n in needed if not _has(_KEY_CHECKS[n][0])]
    if missing:
        logger.warning(
            "Voice mode %r needs %s (not set in backend/.env.local); "
            "falling back to %r. See backend/.env.example for free-tier keys.",
            mode, ", ".join(missing), GEMINI,
        )
        return GEMINI, set()
    working = await _working_providers()
    if not all(n in working for n in needed):
        logger.warning("Voice mode %r keys didn't pass preflight; falling back to %r", mode, GEMINI)
        return GEMINI, set()
    return mode, working - {"deepgram"}


def _elevenlabs_tts() -> tts.TTS:
    return elevenlabs.TTS(
        model=(os.getenv("ELEVENLABS_MODEL") or "eleven_flash_v2_5"),
        encoding="pcm_24000",
        # Default is the plugin's stock female voice; pick an Indian-English one
        # from the ElevenLabs voice library and set ELEVENLABS_VOICE_ID.
        voice_id=os.getenv("ELEVENLABS_VOICE_ID") or "hpp4J3VqNfWAUOO0d1Us",
    )


def _cartesia_tts() -> tts.TTS:
    kwargs = {"model": (os.getenv("CARTESIA_MODEL") or "sonic-3"), "sample_rate": SAMPLE_RATE}
    if _has("CARTESIA_VOICE_ID"):
        kwargs["voice"] = os.environ["CARTESIA_VOICE_ID"]
    return cartesia.TTS(**kwargs)


def _google_cloud_tts() -> tts.TTS:
    return google.TTS(
        voice_name=(os.getenv("GOOGLE_TTS_VOICE") or "en-IN-Chirp3-HD-Kore"),
        language=(os.getenv("GOOGLE_TTS_LANGUAGE") or "en-IN"),
        sample_rate=SAMPLE_RATE,
    )


def build_tts(mode: str, usable: set[str]) -> tts.FallbackAdapter:
    """Chosen provider first, the other one as backup, Google Cloud TTS last.

    ``usable`` is the set of providers whose keys passed preflight.
    """
    chain: list[tuple[str, tts.TTS]] = []
    order = ["elevenlabs", "cartesia"] if mode == "elevenlabs" else ["cartesia", "elevenlabs"]
    for name in order:
        if name in usable:
            chain.append((name, _elevenlabs_tts() if name == "elevenlabs" else _cartesia_tts()))
    # Google Cloud TTS needs a service account; the Gemini API key isn't enough.
    if _has("GOOGLE_APPLICATION_CREDENTIALS"):
        chain.append(("google-cloud", _google_cloud_tts()))

    logger.info("TTS fallback chain: %s", " -> ".join(n for n, _ in chain))
    adapter = tts.FallbackAdapter(
        [t for _, t in chain], max_retry_per_tts=1, sample_rate=SAMPLE_RATE
    )

    @adapter.on("tts_availability_changed")
    def _on_availability(ev: tts.AvailabilityChangedEvent):
        logger.warning("TTS %s available=%s", ev.tts.label, ev.available)

    return adapter


def build_session(mode: str, api_key: str | None, usable_tts: set[str]) -> AgentSession:
    key = api_key if api_key else agents.NOT_GIVEN
    if mode == GEMINI:
        return AgentSession(
            llm=google.realtime.RealtimeModel(
                model=os.getenv(
                    "LIVEKIT_GEMINI_MODEL",
                    "gemini-2.5-flash-native-audio-preview-12-2025",
                ),
                api_key=key,
                # The SDK defaults to API v1, where the Live endpoint 404s.
                api_version=(os.getenv("GEMINI_LIVE_API_VERSION") or "v1beta"),
                # Female voice to match the female 3D avatar; override with GEMINI_VOICE.
                voice=(os.getenv("GEMINI_VOICE") or "Kore"),
                temperature=0.7,
                instructions="You are a professional AI interviewer",
            ),
        )

    return AgentSession(
        stt=deepgram.STT(
            model="nova-3", language=(os.getenv("DEEPGRAM_LANGUAGE") or "en-IN")
        ),
        llm=google.LLM(
            model=(os.getenv("GEMINI_LLM_MODEL") or "gemini-2.5-flash"),
            api_key=key,
            temperature=0.7,
            # Thinking adds seconds per turn; an interviewer reply doesn't need it.
            thinking_config=types.ThinkingConfig(thinking_budget=0),
        ),
        tts=build_tts(mode, usable_tts),
        vad=silero.VAD.load(),
        # LiveKit Cloud end-of-turn model; runs locally if the service is unreachable.
        turn_handling=TurnHandlingOptions(turn_detection=inference.TurnDetector()),
    )


class TurnLatencyLogger:
    """Logs end of candidate speech -> agent starts speaking, per turn.

    End of speech comes from a passive Silero VAD on the candidate's raw audio
    track, the same in every mode. (Session user-state events can't be used:
    the Gemini plugin has no real speech-stopped signal and emits one only
    after each reply.) The VAD only measures; it isn't wired into the session,
    so turn-taking is unchanged. Agent "speaking" fires on its first audio frame.
    """

    MAX_WAIT_S = 20.0  # ignore pairs this far apart (idle prompts, not replies)

    def __init__(self, session: AgentSession, mode: str):
        self.mode = mode
        self.samples_ms: list[float] = []
        self._user_stopped_at: float | None = None
        self._tasks: list[asyncio.Task] = []
        session.on("agent_state_changed", self._on_agent)

    def watch(self, room: rtc.Room, is_candidate: Callable[[rtc.RemoteParticipant], bool]):
        """Start measuring once the candidate's microphone track is subscribed."""

        def on_track(track, _pub, participant):
            if track.kind == rtc.TrackKind.KIND_AUDIO and is_candidate(participant):
                self._tasks.append(asyncio.create_task(self._run_vad(track)))

        room.on("track_subscribed", on_track)
        for p in room.remote_participants.values():
            for pub in p.track_publications.values():
                if pub.track is not None:
                    on_track(pub.track, pub, p)

    async def _run_vad(self, track: rtc.Track):
        try:
            vad_stream = silero.VAD.load().stream()
            audio = rtc.AudioStream(track, sample_rate=16000, num_channels=1)

            async def feed():
                async for ev in audio:
                    vad_stream.push_frame(ev.frame)

            feeder = asyncio.create_task(feed())
            try:
                async for ev in vad_stream:
                    if ev.type == agents.vad.VADEventType.START_OF_SPEECH:
                        self._user_stopped_at = None
                    elif ev.type == agents.vad.VADEventType.END_OF_SPEECH:
                        # the event fires after the silence window; back-date it
                        self._user_stopped_at = time.perf_counter() - ev.silence_duration
            finally:
                feeder.cancel()
                await audio.aclose()
        except asyncio.CancelledError:
            raise
        except Exception as e:  # noqa: BLE001 - measurement must never break an interview
            logger.warning("[voice-latency] VAD stopped: %s", e)

    def _on_agent(self, ev: AgentStateChangedEvent):
        if ev.new_state != "speaking" or self._user_stopped_at is None:
            return
        elapsed = time.perf_counter() - self._user_stopped_at
        self._user_stopped_at = None
        if elapsed > self.MAX_WAIT_S:
            return
        ms = elapsed * 1000
        self.samples_ms.append(ms)
        logger.info(
            "[voice-latency] mode=%s turn=%d latency_ms=%.0f",
            self.mode, len(self.samples_ms), ms,
        )

    def log_summary(self):
        for t in self._tasks:
            t.cancel()
        s = self.samples_ms
        if not s:
            logger.info("[voice-latency] mode=%s no measured turns", self.mode)
            return
        logger.info(
            "[voice-latency] SUMMARY mode=%s turns=%d median_ms=%.0f mean_ms=%.0f min_ms=%.0f max_ms=%.0f",
            self.mode, len(s), statistics.median(s), statistics.mean(s), min(s), max(s),
        )
