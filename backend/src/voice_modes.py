"""Interviewer voice modes for A/B testing.

- ``gemini`` (default): Gemini Live native audio, unchanged from before.
- ``elevenlabs`` / ``cartesia``: cascade of Deepgram STT -> Gemini text LLM ->
  external TTS, wrapped in ``tts.FallbackAdapter``.

Gemini "half-cascade" (``modalities=[TEXT]`` + external TTS) is not offered:
the Live models available to us (``gemini-2.5-flash-native-audio-preview-12-2025``,
``gemini-3.8-live``) reject TEXT output with a 1007 error, and the older
half-cascade Live models are gone.
"""

import logging
import os
import statistics
import time

from google.genai import types
from livekit import agents
from livekit.agents import (
    AgentSession,
    AgentStateChangedEvent,
    TurnHandlingOptions,
    UserStateChangedEvent,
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


def _missing_keys(mode: str) -> list[str]:
    needed = ["DEEPGRAM_API_KEY"]
    needed.append("ELEVEN_API_KEY" if mode == "elevenlabs" else "CARTESIA_API_KEY")
    return [k for k in needed if not _has(k)]


def resolve_voice_mode(requested: str | None) -> str:
    """Pick the session's voice mode: per-session request, then VOICE_MODE env.

    Falls back to ``gemini`` (with a warning) on unknown values or missing keys,
    so a demo never breaks because a key isn't configured.
    """
    source = "participant metadata" if requested else "VOICE_MODE env"
    mode = (requested or os.getenv("VOICE_MODE") or GEMINI).strip().lower()
    if mode not in VOICE_MODES:
        logger.warning(
            "Unknown voice mode %r from %s; using %r. Valid: %s",
            mode, source, GEMINI, ", ".join(VOICE_MODES),
        )
        return GEMINI
    if mode in CASCADE_MODES:
        missing = _missing_keys(mode)
        if missing:
            logger.warning(
                "Voice mode %r needs %s (not set in backend/.env.local); "
                "falling back to %r. See backend/.env.example for free-tier keys.",
                mode, ", ".join(missing), GEMINI,
            )
            return GEMINI
    return mode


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


def build_tts(mode: str) -> tts.FallbackAdapter:
    """Chosen provider first, the other one as backup, Google Cloud TTS last."""
    chain: list[tuple[str, tts.TTS]] = []
    order = ["elevenlabs", "cartesia"] if mode == "elevenlabs" else ["cartesia", "elevenlabs"]
    for name in order:
        if name == "elevenlabs" and _has("ELEVEN_API_KEY"):
            chain.append((name, _elevenlabs_tts()))
        elif name == "cartesia" and _has("CARTESIA_API_KEY"):
            chain.append((name, _cartesia_tts()))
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


def build_session(mode: str, api_key: str | None) -> AgentSession:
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
        tts=build_tts(mode),
        vad=silero.VAD.load(),
        # LiveKit Cloud end-of-turn model; runs locally if the service is unreachable.
        turn_handling=TurnHandlingOptions(turn_detection=inference.TurnDetector()),
    )


class TurnLatencyLogger:
    """Logs end-of-user-speech -> agent-starts-speaking for each turn.

    Uses the same session events in every mode, so the numbers compare across
    modes. Agent "speaking" fires when the first audio frame is played out.
    """

    MAX_WAIT_S = 20.0  # ignore pairs this far apart (idle prompts, not replies)

    def __init__(self, session: AgentSession, mode: str):
        self.mode = mode
        self.samples_ms: list[float] = []
        self._user_stopped_at: float | None = None
        session.on("user_state_changed", self._on_user)
        session.on("agent_state_changed", self._on_agent)

    def _on_user(self, ev: UserStateChangedEvent):
        if ev.new_state == "speaking":
            self._user_stopped_at = None
        elif ev.old_state == "speaking" and ev.new_state == "listening":
            self._user_stopped_at = time.perf_counter()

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
        s = self.samples_ms
        if not s:
            logger.info("[voice-latency] mode=%s no measured turns", self.mode)
            return
        logger.info(
            "[voice-latency] SUMMARY mode=%s turns=%d median_ms=%.0f mean_ms=%.0f min_ms=%.0f max_ms=%.0f",
            self.mode, len(s), statistics.median(s), statistics.mean(s), min(s), max(s),
        )
