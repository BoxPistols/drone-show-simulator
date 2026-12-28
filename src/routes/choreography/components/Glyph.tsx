import type { ReactNode } from 'react';

/** 共通の絵（components/icons/Icon.tsx）に無い、編集と再生の絵。24×24・線の太さ 1.8 で揃える */
const SHAPES = {
  play: <path d="M7 4.5v15l12.5-7.5L7 4.5Z" fill="currentColor" stroke="none" />,
  pause: <path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor" stroke="none" />,
  back: (
    <>
      <path d="M19 5v14L8.5 12 19 5Z" fill="currentColor" stroke="none" />
      <path d="M5.5 5v14" strokeWidth="2.2" />
    </>
  ),
  forward: (
    <>
      <path d="M5 5v14l10.5-7L5 5Z" fill="currentColor" stroke="none" />
      <path d="M18.5 5v14" strokeWidth="2.2" />
    </>
  ),
  restart: <path d="M4.5 4v5h5M4.9 9A8 8 0 1 1 4 13" />,
  undo: <path d="M8.5 4.5 4 9l4.5 4.5M4.5 9H14a5.5 5.5 0 0 1 0 11h-3" />,
  redo: <path d="M15.5 4.5 20 9l-4.5 4.5M19.5 9H10a5.5 5.5 0 0 0 0 11h3" />,
  upload: <path d="M12 15.5V4M7 8.5l5-5 5 5M4.5 20.5h15" />,
  file: (
    <path d="M13.5 3.5h-7a1.5 1.5 0 0 0-1.5 1.5v14A1.5 1.5 0 0 0 6.5 20.5h11A1.5 1.5 0 0 0 19 19V9l-5.5-5.5ZM13.5 3.5V9H19" />
  ),
  shelf: <path d="M6 4h12v16.5l-6-4.2-6 4.2V4Z" />,
  music: (
    <>
      <circle cx="7" cy="17.5" r="2.8" />
      <circle cx="17" cy="15.5" r="2.8" />
      <path d="M9.8 17.5V6.5l10-2v11" />
    </>
  ),
  minus: <path d="M5 12h14" />,
} as const satisfies Record<string, ReactNode>;

export type GlyphName = keyof typeof SHAPES;

/** 飾りの線画。読み上げには出ないので、意味は隣の文字か aria-label で伝える */
export function Glyph({ name, size = 20 }: { name: GlyphName; size?: number }) {
  return (
    <svg
      className="ui-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {SHAPES[name]}
    </svg>
  );
}
