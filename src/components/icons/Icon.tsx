import type { ReactNode } from 'react';

/** 24×24 の枠に描く線画。線の太さは 1.8 で揃える。塗りだけの形は fill を付けて線を消す */
const SHAPES = {
  // 上のメニュー
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  drone: (
    <>
      <circle cx="5.5" cy="6" r="3" />
      <circle cx="18.5" cy="6" r="3" />
      <circle cx="5.5" cy="18" r="3" />
      <circle cx="18.5" cy="18" r="3" />
      <path d="m7.8 8 2.4 2.2M16.2 8l-2.4 2.2M7.8 16l2.4-2.2M16.2 16l-2.4-2.2" />
      <rect x="9.6" y="9.6" width="4.8" height="4.8" rx="1.2" />
    </>
  ),
  route: (
    <>
      <circle cx="5" cy="18" r="2.2" />
      <circle cx="19" cy="6" r="2.2" />
      <path d="M7.2 18H15a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h7.8" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
      <path d="M3.5 10h17M8 2.8V6.5M16 2.8V6.5" />
    </>
  ),
  // 明暗
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.5 1.5M17.2 17.2l1.5 1.5M18.7 5.3l-1.5 1.5M6.8 17.2l-1.5 1.5" />
    </>
  ),
  moon: <path d="M20 14.2A8.2 8.2 0 0 1 9.8 4 8.2 8.2 0 1 0 20 14.2Z" />,
  display: (
    <>
      <rect x="3" y="4" width="18" height="12" rx="1.8" />
      <path d="M9 20.5h6M12 16v4.5" />
    </>
  ),
  // 操作
  search: (
    <>
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="m20.5 20.5-4.8-4.8" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" />
    </>
  ),
  list: <path d="M8.5 6H20M8.5 12H20M8.5 18H20M4 6h.01M4 12h.01M4 18h.01" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  prev: <path d="m14.5 5.5-6.5 6.5 6.5 6.5" />,
  next: <path d="m9.5 5.5 6.5 6.5-6.5 6.5" />,
  up: <path d="m6 14.5 6-6 6 6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  check: <path d="m5 12.5 4.7 4.7L19.5 7.3" />,
  plus: <path d="M12 5v14M5 12h14" />,
  download: <path d="M12 3.5v11.5M7 10.5l5 5 5-5M4.5 20.5h15" />,
  copy: (
    <>
      <rect x="8.5" y="8.5" width="12" height="12" rx="2" />
      <path d="M15.5 8.5v-3a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3" />
    </>
  ),
  pencil: (
    <path d="M4 20l1-4.2L16.6 4.2a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.2 19 4 20Z" />
  ),
  trash: <path d="M4 6.5h16M9.5 6.5V4h5v2.5M6 6.5l1 14h10l1-14M10 10.5v6M14 10.5v6" />,
  // 状態（色を見分けなくても形で区別できるように、1 つずつ輪郭を変える）
  dot: <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none" />,
  ring: <circle cx="12" cy="12" r="5.2" strokeWidth="2.4" />,
  bolt: (
    <path d="M13.5 2.5 5 13.5h5.5L9.5 21.5 19 10h-6l.5-7.5Z" fill="currentColor" stroke="none" />
  ),
  wrench: (
    <path d="M14.4 6.6a4.6 4.6 0 0 1 5.8-1.2l-3 3 .5 2 2 .5 3-3a4.6 4.6 0 0 1-6.3 5.5L8.5 21.3a2.3 2.3 0 0 1-3.3 0l-.5-.5a2.3 2.3 0 0 1 0-3.3l7.9-7.9a4.6 4.6 0 0 1 1.8-3Z" />
  ),
  batteryLow: (
    <>
      <rect x="2.5" y="7" width="16" height="10" rx="2" />
      <path d="M21.5 10.5v3" />
      <path d="M6 10v4" strokeWidth="2.8" />
    </>
  ),
  star: (
    <path
      d="m12 3 2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8L12 3Z"
      fill="currentColor"
      stroke="none"
    />
  ),
  repeat: (
    <path d="M4 11V9.5a3 3 0 0 1 3-3h12.5M16.5 3.5l3 3-3 3M20 13v1.5a3 3 0 0 1-3 3H4.5M7.5 20.5l-3-3 3-3" />
  ),
  // 予定の中身
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5.2l3.4 2" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21.5S5 15.4 5 10.2a7 7 0 0 1 14 0c0 5.2-7 11.3-7 11.3Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  warning: <path d="M12 4 2.8 20h18.4L12 4ZM12 10v5M12 17.6v.1" />,
} as const satisfies Record<string, ReactNode>;

export type IconName = keyof typeof SHAPES;

interface Props {
  name: IconName;
  /** 一辺の大きさ（px） */
  size?: number;
  className?: string;
}

/** 飾りの線画。読み上げには出ないので、意味は隣の文字か aria-label で必ず伝える */
export function Icon({ name, size = 20, className }: Props) {
  return (
    <svg
      className={className ? `ui-icon ${className}` : 'ui-icon'}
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
