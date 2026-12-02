"""OpenCV video proctoring: face presence, multiple faces, and head pose.

Frame in, events out. Uses OpenCV's YuNet face detector, which returns a box
and five landmarks (eyes, nose tip, mouth corners) per face. Head yaw and
pitch are estimated from where the nose sits relative to the eyes and mouth,
measured against a baseline calibrated from the candidate's first few seconds
of frontal pose (webcams are rarely centred on the face).

No eye/iris tracking yet: this catches head turns, not eyes-only glances.
"""

from __future__ import annotations

import math
import urllib.request
from collections import deque
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

MODEL_URL = (
    "https://github.com/opencv/opencv_zoo/raw/main/models/"
    "face_detection_yunet/face_detection_yunet_2023mar.onnx"
)
MODEL_PATH = Path(__file__).resolve().parents[2] / "models" / MODEL_URL.rsplit("/", 1)[1]


def ensure_model(path: Path = MODEL_PATH) -> Path:
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        urllib.request.urlretrieve(MODEL_URL, path)
    return path


@dataclass
class Thresholds:
    # Head-pose offsets from the calibrated baseline, in units of eye distance
    # (yaw) and eye-to-mouth distance (pitch). Roughly 0.2 yaw ~ 20-25 degrees.
    # Tuned on a real webcam: frontal pitch stays within -0.03..+0.05 of the
    # baseline, head-down reads only +0.07..+0.14 (the nose ratio compresses),
    # head-up -0.12..-0.22. Turned heads read |yaw| 0.4-1.4.
    yaw: float = 0.22
    pitch_down: float = 0.08
    pitch_up: float = 0.12
    # How long a state must hold before it becomes an event (seconds).
    no_face_s: float = 1.5  # same 1.5s hold as the coding test's MediaPipe proctor
    multiple_faces_s: float = 1.0
    looking_away_s: float = 1.5
    # "Looking around": many short glances away, none long enough on its own.
    glance_min_s: float = 0.3
    glance_window_s: float = 30.0
    glance_count: int = 4
    calibration_s: float = 2.0
    # Calibrate only on a steady pose: a head turn during the first seconds
    # must not become the "frontal" baseline.
    calib_max_spread: float = 0.12
    # Per-frame pose flickers around the thresholds; take a rolling median and
    # only leave LOOKING_AWAY once back under `release` x the threshold.
    smooth_s: float = 0.6
    release: float = 0.7
    # A flag only ends after its state has been gone this long (detections drop
    # out for a frame or two, e.g. a face on a phone screen).
    end_grace_s: float = 0.6
    min_face_score: float = 0.8


@dataclass
class Face:
    box: tuple[int, int, int, int]
    landmarks: np.ndarray  # 5x2: right eye, left eye, nose, right mouth, left mouth
    score: float


@dataclass
class FrameResult:
    faces: list[Face]
    state: str  # OK | NO_FACE_DETECTED | MULTIPLE_FACES | LOOKING_AWAY | CALIBRATING
    direction: str | None = None  # left | right | up | down
    yaw: float | None = None  # offset from baseline (+ = candidate's left)
    pitch: float | None = None  # offset from baseline (+ = down)


@dataclass
class ProctorEvent:
    kind: str  # NO_FACE_DETECTED | MULTIPLE_FACES | LOOKING_AWAY | FREQUENT_GLANCING
    started_at: float
    ended_at: float | None = None
    detail: str = ""

    @property
    def duration(self) -> float:
        return (self.ended_at or self.started_at) - self.started_at

    @property
    def phase(self) -> str:
        """start/end of a sustained flag; FREQUENT_GLANCING is a one-off."""
        if self.kind == "FREQUENT_GLANCING":
            return "instant"
        return "start" if self.ended_at is None else "end"

    def to_dict(self) -> dict:
        return {
            "kind": self.kind,
            "phase": self.phase,
            "startedAt": round(self.started_at, 2),
            "endedAt": None if self.ended_at is None else round(self.ended_at, 2),
            "duration": round(self.duration, 2),
            "detail": self.detail,
        }


def head_pose(lm: np.ndarray) -> tuple[float, float]:
    """Raw (yaw, pitch) ratios from 5 YuNet landmarks, roll-corrected."""
    r_eye, l_eye, nose, r_mouth, l_mouth = lm.astype(np.float64)
    eye_mid = (r_eye + l_eye) / 2
    mouth_mid = (r_mouth + l_mouth) / 2
    # Rotate into the eye-line frame so a tilted head doesn't read as a turn.
    ex = l_eye - r_eye
    eye_dist = float(np.linalg.norm(ex)) or 1.0
    ux = ex / eye_dist
    uy = np.array([-ux[1], ux[0]])
    n = nose - eye_mid
    m = mouth_mid - eye_mid
    yaw = float(n @ ux) / eye_dist
    face_h = float(m @ uy) or 1.0
    pitch = float(n @ uy) / face_h
    return yaw, pitch


class VisionProctor:
    def __init__(self, thresholds: Thresholds | None = None, model_path: Path | None = None):
        self.t = thresholds or Thresholds()
        self.detector = cv2.FaceDetectorYN.create(
            str(model_path or ensure_model()), "", (320, 320), self.t.min_face_score
        )
        self._input_size: tuple[int, int] | None = None
        self._calib: deque[tuple[float, float, float]] = deque()  # (t, yaw, pitch)
        self.baseline: tuple[float, float] | None = None
        # Sustained-state tracking
        self._pending: tuple[str, float, str] | None = None  # (kind, since, detail)
        self._active: ProctorEvent | None = None
        self._clear_since: float | None = None
        self._away_since: float | None = None
        self._glances: deque[float] = deque()
        self._pose_hist: deque[tuple[float, float, float]] = deque()
        self._glancing_flagged_at = -math.inf
        self.events: list[ProctorEvent] = []
        self._time_by_state: dict[str, float] = {}
        self._last_t: float | None = None
        self._last_state = "CALIBRATING"

    # --- detection -------------------------------------------------------
    def detect(self, frame: np.ndarray) -> list[Face]:
        h, w = frame.shape[:2]
        if self._input_size != (w, h):
            self.detector.setInputSize((w, h))
            self._input_size = (w, h)
        _, raw = self.detector.detect(frame)
        faces = []
        for row in raw if raw is not None else []:
            x, y, bw, bh = (int(v) for v in row[:4])
            faces.append(Face((x, y, bw, bh), row[4:14].reshape(5, 2), float(row[14])))
        return faces

    # --- main entry ------------------------------------------------------
    def process(self, frame: np.ndarray, now: float) -> tuple[FrameResult, list[ProctorEvent]]:
        faces = self.detect(frame)
        result = self._classify(faces, now)
        self._accumulate_time(result.state, now)
        return result, self._update_events(result, now)

    def _classify(self, faces: list[Face], now: float) -> FrameResult:
        if not faces:
            return FrameResult(faces, "NO_FACE_DETECTED")
        if len(faces) > 1:
            return FrameResult(faces, "MULTIPLE_FACES")
        yaw, pitch = head_pose(faces[0].landmarks)
        if self.baseline is None:
            self._calibrate(yaw, pitch, now)
            return FrameResult(faces, "CALIBRATING")
        self._pose_hist.append((now, yaw, pitch))
        while now - self._pose_hist[0][0] > self.t.smooth_s:
            self._pose_hist.popleft()
        hist = np.array(self._pose_hist)
        dy = float(np.median(hist[:, 1])) - self.baseline[0]
        dp = float(np.median(hist[:, 2])) - self.baseline[1]
        k = self.t.release if self._last_state == "LOOKING_AWAY" else 1.0
        direction = None
        if abs(dy) > self.t.yaw * k:
            # Image-space +x is the candidate's left (camera is mirrored vs. them).
            direction = "left" if dy > 0 else "right"
        elif dp > self.t.pitch_down * k:
            direction = "down"
        elif dp < -self.t.pitch_up * k:
            direction = "up"
        return FrameResult(faces, "LOOKING_AWAY" if direction else "OK", direction, dy, dp)

    def _calibrate(self, yaw: float, pitch: float, now: float) -> None:
        # Baseline = median pose over the last calibration_s, once that window
        # is roughly frontal and steady (no turning/nodding inside it).
        if abs(yaw) > 0.35:
            self._calib.clear()
            return
        self._calib.append((now, yaw, pitch))
        while now - self._calib[0][0] > self.t.calibration_s:
            self._calib.popleft()
        arr = np.array(self._calib)
        if (
            now - arr[0, 0] >= self.t.calibration_s * 0.9
            and len(arr) >= 5
            and np.ptp(arr[:, 1]) <= self.t.calib_max_spread
            and np.ptp(arr[:, 2]) <= self.t.calib_max_spread
        ):
            self.baseline = (float(np.median(arr[:, 1])), float(np.median(arr[:, 2])))

    def recalibrate(self) -> None:
        self.baseline = None
        self._calib.clear()

    # --- events ----------------------------------------------------------
    def _update_events(self, r: FrameResult, now: float) -> list[ProctorEvent]:
        out: list[ProctorEvent] = []
        kind = r.state if r.state in ("NO_FACE_DETECTED", "MULTIPLE_FACES", "LOOKING_AWAY") else None
        detail = r.direction or (f"{len(r.faces)} faces" if kind == "MULTIPLE_FACES" else "")

        # Glance counting: short away episodes only. Ones long enough to be
        # LOOKING_AWAY were already flagged on their own.
        if r.state == "LOOKING_AWAY":
            self._away_since = self._away_since or now
        elif self._away_since is not None:
            if self.t.glance_min_s <= now - self._away_since < self.t.looking_away_s:
                self._glances.append(now)
            self._away_since = None
        while self._glances and now - self._glances[0] > self.t.glance_window_s:
            self._glances.popleft()
        if (
            len(self._glances) >= self.t.glance_count
            and now - self._glancing_flagged_at > self.t.glance_window_s
        ):
            self._glancing_flagged_at = now
            ev = ProctorEvent(
                "FREQUENT_GLANCING", now, now,
                f"{len(self._glances)} glances away in {int(self.t.glance_window_s)}s",
            )
            self.events.append(ev)
            out.append(ev)

        # Close the active event once the state has changed for end_grace_s.
        if self._active and self._active.kind != kind:
            self._clear_since = self._clear_since or now
            if now - self._clear_since >= self.t.end_grace_s:
                self._active.ended_at = self._clear_since
                out.append(self._active)
                self._active = self._clear_since = None
        else:
            self._clear_since = None

        if kind is None:
            self._pending = None
            return out
        if self._pending is None or self._pending[0] != kind:
            self._pending = (kind, now, detail)
        hold = {
            "NO_FACE_DETECTED": self.t.no_face_s,
            "MULTIPLE_FACES": self.t.multiple_faces_s,
            "LOOKING_AWAY": self.t.looking_away_s,
        }[kind]
        if self._active is None and now - self._pending[1] >= hold:
            self._active = ProctorEvent(kind, self._pending[1], detail=self._pending[2] or detail)
            self.events.append(self._active)
            out.append(self._active)
        return out

    def _accumulate_time(self, state: str, now: float) -> None:
        if self._last_t is not None:
            dt = min(now - self._last_t, 1.0)  # don't count gaps from dropped frames
            self._time_by_state[self._last_state] = self._time_by_state.get(self._last_state, 0) + dt
        self._last_t, self._last_state = now, state

    def close(self, now: float) -> None:
        if self._active:
            self._active.ended_at = now
            self._active = None

    def summary(self) -> dict:
        total = sum(self._time_by_state.values()) or 1.0
        counts: dict[str, int] = {}
        seconds: dict[str, float] = {}
        for e in self.events:
            counts[e.kind] = counts.get(e.kind, 0) + 1
            seconds[e.kind] = round(seconds.get(e.kind, 0) + e.duration, 1)
        return {
            "attentionPct": round(100 * self._time_by_state.get("OK", 0) / total, 1),
            "secondsObserved": round(total, 1),
            "eventCounts": counts,
            "eventSeconds": seconds,
            "events": [e.to_dict() for e in self.events],
        }


# --- overlay for the local demo -----------------------------------------
COLORS = {
    "OK": (80, 200, 80),
    "CALIBRATING": (200, 200, 0),
    "LOOKING_AWAY": (0, 165, 255),
    "NO_FACE_DETECTED": (0, 0, 255),
    "MULTIPLE_FACES": (0, 0, 255),
}


def draw(frame: np.ndarray, r: FrameResult) -> np.ndarray:
    color = COLORS[r.state]
    for f in r.faces:
        x, y, w, h = f.box
        cv2.rectangle(frame, (x, y), (x + w, y + h), color, 2)
        for px, py in f.landmarks.astype(int):
            cv2.circle(frame, (int(px), int(py)), 3, color, -1)
    label = r.state + (f" ({r.direction})" if r.direction else "")
    if r.yaw is not None:
        label += f"  yaw {r.yaw:+.2f}  pitch {r.pitch:+.2f}"
    cv2.rectangle(frame, (0, 0), (frame.shape[1], 34), (0, 0, 0), -1)
    cv2.putText(frame, label, (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)
    return frame
