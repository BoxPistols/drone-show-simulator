import type { ReactNode } from 'react';

/** 観賞ページだけで使う絵。枠と線の太さは共通の Icon（24×24、線 1.8）に揃える */
const SHAPES = {
  play: <path d="M7.5 4.6v14.8L19.4 12Z" fill="currentColor" stroke="none" />,
  pause: (
    <path
      d="M7 4.8h3.4v14.4H7ZM13.6 4.8H17v14.4h-3.4Z"
      fill="currentColor"
      stroke="none"
      strokeLinejoin="round"
    />
  ),
  skipPrev: (
    <>
      <path d="M18.2 5.6v12.8L8.4 12Z" fill="currentColor" />
      <path d="M5.8 5.6v12.8" />
    </>
  ),
  skipNext: (
    <>
      <path d="M5.8 5.6v12.8l9.8-6.4Z" fill="currentColor" />
      <path d="M18.2 5.6v12.8" />
    </>
  ),
  // 調整のつまみが 3 本
  settings: (
    <>
      <path d="M4 7h9M17.5 7H20M4 12h2.5M11 12h9M4 17h7M15.5 17H20" />
      <circle cx="15.2" cy="7" r="2.2" />
      <circle cx="8.8" cy="12" r="2.2" />
      <circle cx="13.2" cy="17" r="2.2" />
    </>
  ),
  fullscreen: <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
  exitFullscreen: <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />,
  // 椅子
  seat: (
    <path d="M7 11.5V5.5a1.7 1.7 0 0 1 1.7-1.7h6.6A1.7 1.7 0 0 1 17 5.5v6M4.5 11v4.5a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5V11M7 13.5h10M7.5 17v3M16.5 17v3" />
  ),
  // まわりを一周する矢印
  orbit: (
    <>
      <circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none" />
      <path d="M20.5 12a8.5 8.5 0 1 1-3-6.5M18 2.4v3.6h-3.7" />
    </>
  ),
  camera: (
    <>
      <path d="M4 7.5h3.4L9 5h6l1.6 2.5H20a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z" />
      <circle cx="12" cy="13" r="3.6" />
    </>
  ),
  // スピーカー。鳴っているときは音の波、切っているときは斜めの印
  soundOn: (
    <>
      <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Z" />
      <path d="M15.2 9a4.2 4.2 0 0 1 0 6M17.8 6.4a8 8 0 0 1 0 11.2" />
    </>
  ),
  soundOff: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4ZM15.5 9.5l5 5M20.5 9.5l-5 5" />,
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2" />
      <path d="M6 10h.01M9 10h.01M12 10h.01M15 10h.01M18 10h.01M6 14h.01M9 14h6M18 14h.01" />
    </>
  ),
  hide: (
    <path d="M9.9 5.7A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-2.9 3.6M6.1 7.4A15.6 15.6 0 0 0 2.5 12S6 18.5 12 18.5a9.3 9.3 0 0 0 4.2-1M9.9 10.1a2.8 2.8 0 0 0 4 4M4 4l16 16" />
  ),
} as const satisfies Record<string, ReactNode>;

export type ShowIconName = keyof typeof SHAPES;

/** 飾りの線画。読み上げには出ないので、意味は隣の文字か aria-label で必ず伝える */
export function ShowIcon({ name, size = 22 }: { name: ShowIconName; size?: number }) {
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
