import type { ReactNode } from 'react';

const P: Record<string, ReactNode> = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke="none" />,
  pause: <path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor" stroke="none" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />,
  undo: <path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3" />,
  redo: <path d="m15 14 5-5-5-5M20 9H10a6 6 0 0 0 0 12h3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  trash: <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
  folder: <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  file: <path d="M6 3h8l5 5v13H6zM14 3v5h5" />,
  save: <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" />,
  download: <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  zoomIn: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5M11 8v6M8 11h6" /></>,
  zoomOut: <><circle cx="11" cy="11" r="6" /><path d="m20 20-4.5-4.5M8 11h6" /></>,
  metronome: <path d="M9 3h6l3 18H6zM12 17 16 7M10 13h4" />,
  loop: <path d="M17 3l3 3-3 3M4 11V9a3 3 0 0 1 3-3h13M7 21l-3-3 3-3M20 13v2a3 3 0 0 1-3 3H4" />,
  tracks: <path d="M4 6h16M4 12h16M4 18h16" />,
  sliders: <path d="M5 4v16M12 4v16M19 4v16M3 9h4M10 15h4M17 8h4" />,
  midi: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 5v8M11 5v8M15 5v8M19 5v8M9 13v6M13 13v6M17 13v6" /></>,
  inspector: <><circle cx="12" cy="12" r="9" /><path d="M12 8v.01M12 11v5" /></>,
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3" />,
  chevron: <path d="m6 9 6 6 6-6" />,
  keyboard: <><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></>,
  layout: <><rect x="4" y="3" width="16" height="18" rx="1.5" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
  layoutH: <><rect x="2" y="7" width="20" height="10" rx="1.5" /><path d="M6 12h12" /></>,
  pointer: <path d="m5 3 14 8-6 1.5L10 19z" />,
  rest: <path d="M9 4h6l-4 5 4 4-5 7" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  paste: <><path d="M9 4h6v3H9z" /><path d="M8 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" /></>,
  scissors: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="m8.5 8 11 9M8.5 16l11-9" /></>,
  up: <path d="m6 15 6-6 6 6" />,
  down: <path d="m6 9 6 6 6-6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  install: <path d="M12 3v12M7 10l5 5 5-5M5 20h14" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v6M12 7.5v.01" /></>,
  music: <path d="M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z" />,
};

export function Icon({ name, size = 18, className = '' }: { name: keyof typeof P | string; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {P[name]}
    </svg>
  );
}

/** Pictogramme d'une valeur de note (ronde → triple-croche). */
export function DurIcon({ dur, rest = false, size = 22 }: { dur: number; rest?: boolean; size?: number }) {
  if (rest) return <Icon name="rest" size={size} />;
  const filled = dur >= 4;
  const flags = dur >= 8 ? Math.log2(dur) - 2 : 0;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <ellipse cx="9" cy="17" rx="4.6" ry="3.4" transform="rotate(-20 9 17)" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.7" />
      {dur > 1 && <path d="M13.2 16V3.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />}
      {Array.from({ length: flags }).map((_, i) => (
        <path key={i} d={`M13.2 ${3.5 + i * 3.2}c3 1 5 3 4 6.5`} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      ))}
    </svg>
  );
}
