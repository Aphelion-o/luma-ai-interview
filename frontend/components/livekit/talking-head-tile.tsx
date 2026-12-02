'use client';

import { cn } from '@/lib/utils';

import { useEffect, useRef, useState } from 'react';

import type { AgentState } from '@livekit/components-react';

// Client-side 3D interviewer avatar.
// TalkingHead (three.js) renders the avatar; HeadAudio turns the agent's
// LiveKit audio track into Oculus visemes in real time. When `playAudio` is
// set, this tile also PLAYS the agent audio, delayed slightly so the lips
// line up with the voice (LiveKit's renderer then skips the agent track).

/** Avatar mode: 'talkinghead' (default) or 'none' (voice-only bars). */
export const AVATAR_MODE = process.env.NEXT_PUBLIC_AVATAR_MODE ?? 'talkinghead';

// HeadAudio needs ~50-100 ms to classify a sound; delay playback to match.
const LIPSYNC_DELAY_S = 0.1;

const AVATAR_URL =
  process.env.NEXT_PUBLIC_AVATAR_URL ?? '/avatars/interviewer.glb';

// Settings for TalkingHead's bundled MPFB avatar (CC0), from its siteconfig.js.
const AVATAR_CONFIG = {
  url: AVATAR_URL,
  body: 'F',
  avatarMood: 'happy', // MPFB preset: adds a slight resting smile
  lipsyncLang: 'en',
  baseline: { headRotateX: -0.01, eyeBlinkLeft: 0.05, eyeBlinkRight: 0.05 },
};

interface TalkingHeadTileProps {
  state: AgentState;
  /** Speech to lip-sync to, e.g. the agent's remote LiveKit audio track. */
  mediaStreamTrack?: MediaStreamTrack;
  /** Play the track through the avatar (delayed for lip-sync). Default true. */
  playAudio?: boolean;
  className?: string;
}

export const TalkingHeadTile = ({
  state,
  mediaStreamTrack,
  playAudio = true,
  className,
  ref,
}: React.ComponentProps<'div'> & TalkingHeadTileProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<TalkingHeadInstance | null>(null);
  const headAudioRef = useRef<AudioWorkletNode | null>(null);
  const outputGainRef = useRef<GainNode | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string>('');

  // 1. Create the avatar and the lip-sync node once.
  useEffect(() => {
    let cancelled = false;
    const el = containerRef.current;
    if (!el) return;

    (async () => {
      try {
        const [{ TalkingHead }, { HeadAudio }] = await Promise.all([
          import('@met4citizen/talkinghead'),
          import('@met4citizen/headaudio/dist/headaudio.min.mjs'),
        ]);
        if (cancelled) return;

        const head = new TalkingHead(el, {
          ttsEndpoint: 'N/A',
          lipsyncModules: [],
          lipsyncLang: 'en',
          cameraView: 'upper',
          cameraRotateEnable: false,
          cameraZoomEnable: false,
          cameraPanEnable: false,
          avatarSpeakingEyeContact: 0.8,
          avatarIdleEyeContact: 0.5,
          modelFPS: 60, // smoother viseme ramps than the default 30
        });
        headRef.current = head;

        await head.showAvatar(AVATAR_CONFIG, (ev: ProgressEvent) => {
          if (ev.lengthComputable) {
            setProgress(`${Math.round((ev.loaded / ev.total) * 100)}%`);
          }
        });
        if (cancelled) return;

        await head.audioCtx.audioWorklet.addModule(
          '/headaudio/headworklet.min.mjs'
        );
        // Library defaults for viseme timing and mouth opening; larger
        // values only exaggerated misclassifications. Clean TTS audio needs
        // no silence calibration.
        const headaudio = new HeadAudio(head.audioCtx, {
          visemeMinMs: 120,
          parameterData: {
            vadMode: 1,
            vadGateActiveDb: -40,
            vadGateInactiveDb: -60,
            silMode: 0,
          },
        });
        await headaudio.loadModel('/headaudio/model-en-mixed.bin');
        if (cancelled) return;

        // Speech path: source -> analyser (drives head nods) -> speech gain
        //   -> HeadAudio (visemes, no delay)
        //   -> delay -> output gain -> reverb -> speakers
        const delay = new DelayNode(head.audioCtx, {
          delayTime: LIPSYNC_DELAY_S,
        });
        const outputGain = new GainNode(head.audioCtx, { gain: 0 });
        head.audioSpeechGainNode.disconnect(head.audioReverbNode);
        head.audioSpeechGainNode.connect(headaudio);
        head.audioSpeechGainNode.connect(delay);
        delay.connect(outputGain).connect(head.audioReverbNode);
        outputGainRef.current = outputGain;

        // The MPFB avatar has no viseme_sil blend shape, so guard every key.
        headaudio.onvalue = (key: string, value: number) => {
          const target = head.mtAvatar[key];
          if (target)
            Object.assign(target, { newvalue: value, needsUpdate: true });
        };
        head.opt.update = headaudio.update.bind(headaudio);

        let lastEnded = 0;
        headaudio.onended = () => {
          lastEnded = Date.now();
        };
        headaudio.onstarted = () => {
          if (Date.now() - lastEnded > 150) {
            head.lookAtCamera(500);
            head.speakWithHands();
          }
        };

        headAudioRef.current = headaudio;
        head.start();
        await head.audioCtx.resume().catch(() => {});
        setReady(true);
      } catch (e) {
        console.error('TalkingHead init failed', e);
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();

    return () => {
      cancelled = true;
      headAudioRef.current?.disconnect();
      headAudioRef.current = null;
      const head = headRef.current;
      headRef.current = null;
      if (head) {
        head.stop();
        head.audioCtx?.close().catch(() => {});
        head.renderer?.dispose();
        el.replaceChildren();
      }
    };
  }, []);

  // 2. Route the speech track through the avatar's audio graph.
  useEffect(() => {
    if (!mediaStreamTrack) return;
    const head = headRef.current;
    const outputGain = outputGainRef.current;
    const stream = new MediaStream([mediaStreamTrack]);

    // Chrome only pulls remote WebRTC audio into Web Audio if a media
    // element is attached to the stream. Until the avatar is ready (or if
    // it failed), this element plays the audio itself so it is never lost.
    const element = new Audio();
    element.srcObject = stream;
    const viaAvatar = ready && !!head && !!outputGain;
    element.muted = viaAvatar || !playAudio;
    element.play().catch(() => {});
    if (!viaAvatar) {
      return () => {
        element.pause();
        element.srcObject = null;
      };
    }

    outputGain.gain.value = playAudio ? 1 : 0;
    const source = head.audioCtx.createMediaStreamSource(stream);
    source.connect(head.audioAnalyzerNode);
    head.audioCtx.resume().catch(() => {});

    return () => {
      source.disconnect();
      outputGain.gain.value = 0;
      element.pause();
      element.srcObject = null;
    };
  }, [ready, mediaStreamTrack, playAudio]);

  // 3. Drive idle vs speaking body language from the agent state.
  useEffect(() => {
    const head = headRef.current;
    if (!ready || !head) return;
    head.isSpeaking = state === 'speaking';
    // Selects TalkingHead's speaking vs idle pose/gesture templates.
    head.stateName = state === 'speaking' ? 'speaking' : 'idle';
    if (state === 'listening') head.lookAtCamera(500);
  }, [ready, state]);

  return (
    <div ref={ref} className={cn('relative', className)}>
      <div ref={containerRef} className="h-full w-full" />
      {!ready && (
        <div className="text-muted-foreground absolute inset-0 grid place-content-center text-xs">
          {error
            ? `Avatar failed to load: ${error}`
            : `Loading interviewer… ${progress}`}
        </div>
      )}
    </div>
  );
};
