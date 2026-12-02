// Minimal typings for the untyped TalkingHead / HeadAudio ES modules.

interface TalkingHeadInstance {
  audioCtx: AudioContext;
  renderer?: { dispose(): void };
  mtAvatar: Record<string, Record<string, unknown> | undefined>;
  opt: Record<string, unknown> & { update?: (dt: number) => void };
  isSpeaking: boolean;
  stateName: string;
  audioAnalyzerNode: AnalyserNode;
  audioSpeechGainNode: GainNode;
  audioReverbNode: AudioNode;
  showAvatar(
    avatar: Record<string, unknown>,
    onprogress?: (ev: ProgressEvent) => void
  ): Promise<void>;
  start(): void;
  stop(): void;
  lookAtCamera(ms: number): void;
  speakWithHands(): void;
}

declare module '@met4citizen/talkinghead' {
  export const TalkingHead: new (
    node: HTMLElement,
    opt?: Record<string, unknown>
  ) => TalkingHeadInstance;
}

declare module '@met4citizen/headaudio/dist/headaudio.min.mjs' {
  export class HeadAudio extends AudioWorkletNode {
    constructor(ctx: BaseAudioContext, options?: Record<string, unknown>);
    loadModel(url: string): Promise<void>;
    update(dt: number): void;
    onvalue: ((key: string, value: number) => void) | null;
    onstarted: ((data: unknown) => void) | null;
    onended: ((data: unknown) => void) | null;
  }
}
