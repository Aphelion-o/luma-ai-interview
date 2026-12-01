'use client';

import { Toggle } from '@/components/ui/toggle';
import { cn } from '@/lib/utils';

import * as React from 'react';

import { useTrackToggle } from '@livekit/components-react';
import {
  MicrophoneIcon,
  MicrophoneSlashIcon,
  MonitorArrowUpIcon,
  SpinnerIcon,
  VideoCameraIcon,
  VideoCameraSlashIcon,
} from '@phosphor-icons/react/dist/ssr';
import { Track } from 'livekit-client';

export type TrackToggleProps = React.ComponentProps<typeof Toggle> & {
  source: Parameters<typeof useTrackToggle>[0]['source'];
  pending?: boolean;
};

function renderSourceIcon(
  source: Track.Source,
  enabled: boolean,
  pending = false
) {
  const iconClassName = cn(pending && 'animate-spin');

  if (pending) {
    return <SpinnerIcon weight="bold" className={iconClassName} />;
  }

  switch (source) {
    case Track.Source.Microphone:
      return enabled ? (
        <MicrophoneIcon weight="bold" className={iconClassName} />
      ) : (
        <MicrophoneSlashIcon weight="bold" className={iconClassName} />
      );
    case Track.Source.Camera:
      return enabled ? (
        <VideoCameraIcon weight="bold" className={iconClassName} />
      ) : (
        <VideoCameraSlashIcon weight="bold" className={iconClassName} />
      );
    case Track.Source.ScreenShare:
      return <MonitorArrowUpIcon weight="bold" className={iconClassName} />;
    default:
      return null;
  }
}

export function TrackToggle({
  source,
  pressed,
  pending,
  className,
  ...props
}: TrackToggleProps) {
  return (
    <Toggle
      pressed={pressed}
      aria-label={`Toggle ${source}`}
      className={cn(className)}
      {...props}
    >
      {renderSourceIcon(source, pressed ?? false, pending)}
      {props.children}
    </Toggle>
  );
}
