'use client';

import { AVATAR_MODE } from '@/components/livekit/talking-head-tile';

import {
  AudioTrack,
  useTracks,
  useVoiceAssistant,
} from '@livekit/components-react';
import { Track } from 'livekit-client';

// Same as LiveKit's RoomAudioRenderer, except that when the 3D avatar is
// active it skips the agent's voice: TalkingHeadTile plays that track itself,
// delayed so the lips stay in sync. Muting via `muted` would stop the server
// from sending the track, so it must be left out instead.
export function RoomAudioRenderer() {
  const { audioTrack: agentAudio, videoTrack: agentVideo } =
    useVoiceAssistant();
  const avatarPlaysAgent = AVATAR_MODE === 'talkinghead' && !agentVideo;
  const skipSid = avatarPlaysAgent
    ? agentAudio?.publication?.trackSid
    : undefined;

  const tracks = useTracks(
    [
      Track.Source.Microphone,
      Track.Source.ScreenShareAudio,
      Track.Source.Unknown,
    ],
    { updateOnlyOn: [], onlySubscribed: true }
  ).filter(
    t =>
      !t.participant.isLocal &&
      t.publication.kind === Track.Kind.Audio &&
      t.publication.trackSid !== skipSid
  );

  return (
    <div style={{ display: 'none' }}>
      {tracks.map(t => (
        <AudioTrack key={t.publication.trackSid} trackRef={t} />
      ))}
    </div>
  );
}
