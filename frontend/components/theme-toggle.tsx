'use client';

import { cn } from '@/lib/utils';

import { useSyncExternalStore } from 'react';

import { useTheme } from 'next-themes';

import { MonitorIcon, MoonIcon, SunIcon } from '@phosphor-icons/react';

interface ThemeToggleProps {
  className?: string;
}

const emptySubscribe = () => () => {};

export function ThemeToggle({ className }: ThemeToggleProps) {
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const { theme, setTheme } = useTheme();

  if (!mounted) {
    // To prevent hydration mismatch, we render a static placeholder on the server.
    // We manually construct the class string to ensure a consistent order and avoid issues with tailwind-merge.
    const placeholderClasses =
      'h-[26px] w-[84px] animate-pulse rounded-full border bg-muted';
    const finalClassName = [placeholderClasses, className]
      .filter(Boolean)
      .join(' ');
    return <div className={finalClassName} />;
  }

  return (
    <div
      className={cn(
        'text-foreground bg-background flex flex-row justify-end divide-x overflow-hidden rounded-full border',
        className
      )}
    >
      <span className="sr-only">Color scheme toggle</span>
      <button
        type="button"
        onClick={() => setTheme('dark')}
        className="cursor-pointer p-1 pl-1.5"
      >
        <span className="sr-only">Enable dark color scheme</span>
        <MoonIcon
          size={16}
          weight="bold"
          className={cn(theme !== 'dark' && 'opacity-25')}
        />
      </button>
      <button
        type="button"
        onClick={() => setTheme('light')}
        className="cursor-pointer px-1.5 py-1"
      >
        <span className="sr-only">Enable light color scheme</span>
        <SunIcon
          size={16}
          weight="bold"
          className={cn(theme !== 'light' && 'opacity-25')}
        />
      </button>
      <button
        type="button"
        onClick={() => setTheme('system')}
        className="cursor-pointer p-1 pr-1.5"
      >
        <span className="sr-only">Enable system color scheme</span>
        <MonitorIcon
          size={16}
          weight="bold"
          className={cn(theme !== 'system' && 'opacity-25')}
        />
      </button>
    </div>
  );
}
