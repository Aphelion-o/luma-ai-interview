// Browser-side dual-channel capture. Each channel (interviewer mic, meeting tab
// audio) runs through its own energy-based voice activity detector; every
// finished utterance is encoded as a 16 kHz mono WAV and handed to `onSegment`.
// Keeping the channels separate is what tells us who spoke, with no diarisation.
import type { Speaker } from './types';

const SAMPLE_RATE = 16_000;
const FRAME_MS = 100;
const FRAME_SAMPLES = (SAMPLE_RATE * FRAME_MS) / 1000;
const PREROLL_FRAMES = 3; // keep 300 ms before speech starts
const END_SILENCE_FRAMES = 9; // 900 ms of silence ends an utterance
const MAX_SEGMENT_FRAMES = 150; // cut long monologues every 15 s
const MIN_SPEECH_FRAMES = 5; // ignore blips shorter than 500 ms
const MIN_THRESHOLD = 0.012;

// Collects 128-sample render quanta into 100 ms frames and posts them out.
const WORKLET_SOURCE = `
class FrameCollector extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(${FRAME_SAMPLES}); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice()); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('frame-collector', FrameCollector);
`;

export interface AudioSegment {
  speaker: Speaker;
  wav: Blob;
  /** ms since capture started, at the start of speech. */
  startedAtMs: number;
}

class VadChannel {
  private frames: Float32Array[] = [];
  private preroll: Float32Array[] = [];
  private inSpeech = false;
  private silentFrames = 0;
  private speechFrames = 0;
  private noiseFloor = 0.005;
  private segmentStart = 0;
  level = 0;
  paused = false;

  constructor(
    private speaker: Speaker,
    private startTime: number,
    private emit: (segment: AudioSegment) => void
  ) {}

  push(frame: Float32Array) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.level = rms;
    if (this.paused) {
      this.reset();
      return;
    }

    const threshold = Math.max(MIN_THRESHOLD, this.noiseFloor * 3);
    const voiced = rms > threshold;
    if (!voiced) {
      // Track background noise slowly so the threshold adapts to the room.
      this.noiseFloor = this.noiseFloor * 0.95 + rms * 0.05;
    }

    if (!this.inSpeech) {
      this.preroll.push(frame);
      if (this.preroll.length > PREROLL_FRAMES) this.preroll.shift();
      if (voiced) {
        this.inSpeech = true;
        this.frames = [...this.preroll];
        this.preroll = [];
        this.segmentStart =
          performance.now() - this.startTime - this.frames.length * FRAME_MS;
        this.speechFrames = 1;
        this.silentFrames = 0;
      }
      return;
    }

    this.frames.push(frame);
    if (voiced) {
      this.speechFrames++;
      this.silentFrames = 0;
    } else {
      this.silentFrames++;
    }

    if (
      this.silentFrames >= END_SILENCE_FRAMES ||
      this.frames.length >= MAX_SEGMENT_FRAMES
    ) {
      this.flush();
    }
  }

  flush() {
    if (this.inSpeech && this.speechFrames >= MIN_SPEECH_FRAMES) {
      this.emit({
        speaker: this.speaker,
        wav: encodeWav(this.frames),
        startedAtMs: this.segmentStart,
      });
    }
    this.reset();
  }

  private reset() {
    this.inSpeech = false;
    this.frames = [];
    this.speechFrames = 0;
    this.silentFrames = 0;
  }
}

function encodeWav(frames: Float32Array[]): Blob {
  const samples = frames.reduce((n, f) => n + f.length, 0);
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const writeString = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++)
      view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, samples * 2, true);
  let offset = 44;
  for (const frame of frames) {
    for (let i = 0; i < frame.length; i++) {
      const s = Math.max(-1, Math.min(1, frame[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export class DualChannelCapture {
  private ctx: AudioContext | null = null;
  private streams: MediaStream[] = [];
  private channels: VadChannel[] = [];

  constructor(private onSegment: (segment: AudioSegment) => void) {}

  /**
   * Prompts for the mic, then for a tab to share. In Chrome's picker the
   * interviewer picks the Google Meet tab and keeps "Share tab audio" on.
   * Call from a click handler.
   */
  async start(onEnded: () => void): Promise<void> {
    const mic = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true },
    });
    this.streams.push(mic);

    let tab: MediaStream;
    try {
      tab = await navigator.mediaDevices.getDisplayMedia({
        video: true, // Chrome requires video to offer tab audio; we drop it.
        audio: { echoCancellation: false, noiseSuppression: false },
        // Chrome-only hints: prefer tabs and keep the tab audible locally.
        ...({
          preferCurrentTab: false,
          selfBrowserSurface: 'exclude',
          suppressLocalAudioPlayback: false,
        } as Record<string, unknown>),
      } as DisplayMediaStreamOptions);
    } catch (err) {
      this.stop();
      throw err;
    }
    this.streams.push(tab);

    if (tab.getAudioTracks().length === 0) {
      this.stop();
      throw new Error(
        'No tab audio shared. Pick the Meet tab and turn on "Share tab audio".'
      );
    }
    // No face or video analysis: drop the video track immediately.
    tab.getVideoTracks().forEach(t => t.stop());
    tab.getAudioTracks()[0].addEventListener('ended', onEnded);

    const ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    this.ctx = ctx;
    const url = URL.createObjectURL(
      new Blob([WORKLET_SOURCE], { type: 'application/javascript' })
    );
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);

    const startTime = performance.now();
    const wire = (stream: MediaStream, speaker: Speaker) => {
      const channel = new VadChannel(speaker, startTime, this.onSegment);
      const source = ctx.createMediaStreamSource(
        new MediaStream(stream.getAudioTracks())
      );
      const node = new AudioWorkletNode(ctx, 'frame-collector');
      node.port.onmessage = e => channel.push(e.data as Float32Array);
      source.connect(node);
      // Worklets only run when connected to the graph; route to a muted sink.
      const sink = ctx.createGain();
      sink.gain.value = 0;
      node.connect(sink).connect(ctx.destination);
      this.channels.push(channel);
    };
    wire(mic, 'Interviewer');
    wire(tab, 'Candidate');
  }

  /** RMS levels for the meters: [interviewer, candidate]. */
  levels(): [number, number] {
    return [this.channels[0]?.level ?? 0, this.channels[1]?.level ?? 0];
  }

  setPaused(paused: boolean) {
    for (const c of this.channels) c.paused = paused;
  }

  stop() {
    for (const c of this.channels) c.flush();
    this.channels = [];
    for (const s of this.streams) s.getTracks().forEach(t => t.stop());
    this.streams = [];
    void this.ctx?.close();
    this.ctx = null;
  }
}
