/**
 * 操作欄とメニューを出しておくか。
 * shown = 出ている / idle = 操作が無くて自動で消えた / off = 利用者が h キーなどで消した
 */
export type HudMode = 'shown' | 'idle' | 'off';

export type HudEvent =
  /** マウス・指・キーの操作 */
  | 'activity'
  /** 操作の無い時間が続いた */
  | 'timeout'
  /** 必ず出す（キーボードのフォーカスが部品に入った、設定やヘルプを開いた、画面をタップした） */
  | 'reveal'
  /** 利用者が自分で出し入れした（h キー） */
  | 'toggle';

/** 操作が無いとき、消すまでの時間（ミリ秒） */
export const HUD_IDLE_MS = 4000;

/**
 * これ未満のカーソルの動きは操作とみなさない（px）。
 * 机の揺れと、配置が変わったときにブラウザが出す「動いていない pointermove」を除くため
 */
export const POINTER_SLOP_PX = 4;

export function hudReducer(mode: HudMode, event: HudEvent): HudMode {
  switch (event) {
    case 'activity':
      // 自分で消したときは、マウスを動かしただけでは戻さない
      return mode === 'idle' ? 'shown' : mode;
    case 'timeout':
      return mode === 'shown' ? 'idle' : mode;
    case 'reveal':
      return 'shown';
    case 'toggle':
      return mode === 'shown' ? 'off' : 'shown';
  }
}
