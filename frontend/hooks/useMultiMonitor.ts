'use client';

import { useEffect, useRef, useState } from 'react';

export type MultiMonitorState = {
  /** Chromium Window Management API (`screen.isExtended`) is present. */
  supported: boolean;
  /** `true` when more than one display is connected. `null` when unsupported. */
  isExtended: boolean | null;
};

type ScreenWithExtended = {
  isExtended?: boolean;
  addEventListener(type: 'change', listener: EventListener): void;
  removeEventListener(type: 'change', listener: EventListener): void;
};

function getScreen(): ScreenWithExtended | null {
  if (typeof window === 'undefined') return null;
  // DOM lib here types Screen without isExtended or EventTarget methods.
  return window.screen as unknown as ScreenWithExtended;
}

function readMonitorState(): MultiMonitorState {
  const screen = getScreen();
  if (!screen || typeof screen.isExtended !== 'boolean') {
    return { supported: false, isExtended: null };
  }
  return { supported: true, isExtended: screen.isExtended };
}

/**
 * Subscribe to display connect/disconnect. No-ops where `screen.isExtended`
 * is missing (Firefox, Safari). Does not call `getScreenDetails()`.
 * Returns an unsubscribe function.
 */
export function onMonitorChange(cb: (isExtended: boolean) => void): () => void {
  const screen = getScreen();
  if (!screen || typeof screen.isExtended !== 'boolean') {
    return () => {};
  }

  const handler = () => {
    if (typeof screen.isExtended === 'boolean') {
      cb(screen.isExtended);
    }
  };

  screen.addEventListener('change', handler);
  return () => {
    screen.removeEventListener('change', handler);
  };
}

/**
 * Live multi-monitor detection via `window.screen.isExtended`.
 * `onChange` fires only when the value changes after mount (a display
 * connected or disconnected mid-session), not for the initial reading.
 */
export function useMultiMonitor(
  onChange?: (isExtended: boolean) => void
): MultiMonitorState {
  const [state, setState] = useState<MultiMonitorState>({
    supported: false,
    isExtended: null,
  });
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    setState(readMonitorState());

    return onMonitorChange(isExtended => {
      setState({ supported: true, isExtended });
      onChangeRef.current?.(isExtended);
    });
  }, []);

  return state;
}
