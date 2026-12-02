'use client';

import { TalkingHeadTile } from '@/components/livekit/talking-head-tile';
import { Button } from '@/components/ui/button';

import { useEffect, useRef, useState } from 'react';

type Source = 'none' | 'mic' | 'file';

// Standalone avatar test bench: lip-syncs the 3D interviewer to your
// microphone or an audio file, without LiveKit or the agent running.
export default function AvatarDemoPage() {
  const [track, setTrack] = useState<MediaStreamTrack>();
  const [source, setSource] = useState<Source>('none');
  const audioRef = useRef<HTMLAudioElement>(null);
  const [fileUrl, setFileUrl] = useState<string>();

  useEffect(() => () => track?.stop(), [track]);

  async function startMic() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    setTrack(stream.getAudioTracks()[0]);
    setSource('mic');
  }

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (fileUrl) URL.revokeObjectURL(fileUrl);
    setFileUrl(URL.createObjectURL(file));
    setSource('file');
  }

  function onPlay() {
    const audio = audioRef.current as
      | (HTMLAudioElement & {
          captureStream?: () => MediaStream;
          mozCaptureStream?: () => MediaStream;
        })
      | null;
    const stream = audio?.captureStream?.() ?? audio?.mozCaptureStream?.();
    const t = stream?.getAudioTracks()[0];
    if (t && t.id !== track?.id) setTrack(t);
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-4">
      <h1 className="text-2xl font-semibold">AI interviewer avatar demo</h1>
      <p className="text-muted-foreground text-center text-sm">
        Free, in-browser 3D avatar (TalkingHead + HeadAudio). Lip-sync is
        computed from the audio itself, so it works with any voice source.
      </p>

      <TalkingHeadTile
        state={source === 'none' ? 'listening' : 'speaking'}
        mediaStreamTrack={track}
        playAudio={false}
        className="bg-muted/30 aspect-square w-full max-w-xl rounded-xl"
      />

      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button onClick={startMic} disabled={source === 'mic'}>
          {source === 'mic' ? 'Listening to mic…' : 'Lip-sync to my microphone'}
        </Button>
        <label className="text-sm">
          or an audio file:{' '}
          <input type="file" accept="audio/*" onChange={onFile} />
        </label>
      </div>
      {fileUrl && (
        <audio ref={audioRef} src={fileUrl} controls onPlay={onPlay} />
      )}
    </div>
  );
}
