import { isTap } from '../picking';

/**
 * 舞台の上での操作（ドラッグ・ピンチ・ホイール・クリック・タップ・マウスを乗せる）を、意味のある合図に直す。
 * 何が動くか（カメラか、見回しか）はここでは決めない。
 */

export interface PointerHandlers {
  /** 1 本の指かボタンを押したまま動かした量（CSS ピクセル） */
  onDrag: (dx: number, dy: number) => void;
  /** 拡大・縮小。ratio が 1 より大きいと遠ざかる */
  onZoom: (ratio: number) => void;
  onTap: (tap: { x: number; y: number; pointerType: string; shiftKey: boolean }) => void;
}

export interface PointerInput {
  /** 1 本の指かボタンでつかんでいるか */
  readonly held: boolean;
  /** 指やボタンが 1 つでも押されているか */
  readonly pressed: boolean;
  /** ボタンを押していないマウスの位置。舞台の外なら null */
  readonly hover: { readonly x: number; readonly y: number } | null;
  /** hover が前回 takeHoverChange を呼んでから変わったか。読むと印を消す */
  takeHoverChange: () => boolean;
  dispose: () => void;
}

/** ホイールの 1 行を何ピクセルとみなすか（Firefox のマウスは行数で知らせる） */
const LINE_PX = 16;
/** ホイール 1px あたりの拡大率の変化。1 目盛り（約 100px）で 1 割 */
const WHEEL_RATE = 0.001;
/** 1 回のホイールで数える上限（px）。慣性で大きな値が来ても飛ばない */
const WHEEL_MAX = 240;

export function listenPointer(el: HTMLElement, on: PointerHandlers): PointerInput {
  const pointers = new Map<number, { x: number; y: number }>();
  /** クリックかタップになり得る 1 本目。舞台の上で押されたときだけ作る */
  let first: {
    x: number;
    y: number;
    at: number;
    move: number;
    type: string;
    multi: boolean;
  } | null = null;
  let held = false;
  let px = 0;
  let py = 0;
  let pinch = 0;
  let hover: { x: number; y: number } | null = null;
  let hoverChanged = false;

  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const setHover = (next: typeof hover) => {
    hover = next;
    hoverChanged = true;
  };

  const down = (e: PointerEvent) => {
    // マウスは左のボタンだけで動かす（右のボタンはブラウザのメニューを開く）
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const now = performance.now();
      first = { x: e.clientX, y: e.clientY, at: now, move: 0, type: e.pointerType, multi: false };
      setHover(null);
      held = true;
      px = e.clientX;
      py = e.clientY;
      el.style.cursor = 'grabbing';
    } else {
      if (first) first.multi = true;
      held = false;
      pinch = pinchDistance();
    }
  };
  const up = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    const tapped =
      first !== null &&
      e.type === 'pointerup' &&
      pointers.size === 1 &&
      isTap({
        maxMove: first.move,
        durationMs: performance.now() - first.at,
        pointerType: first.type,
        multiTouch: first.multi,
      });
    const pointerType = first?.type ?? e.pointerType;
    pointers.delete(e.pointerId);
    held = pointers.size === 1;
    if (held) {
      const p = [...pointers.values()][0]!;
      px = p.x;
      py = p.y;
    }
    if (pointers.size === 0) {
      first = null;
      el.style.cursor = 'grab';
    }
    if (tapped) on.onTap({ x: e.clientX, y: e.clientY, pointerType, shiftKey: e.shiftKey });
  };
  /** 押している指とボタンを、すべて離したことにする */
  const release = () => {
    pointers.clear();
    first = null;
    held = false;
    el.style.cursor = 'grab';
  };
  const move = (e: PointerEvent) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    // 窓の外やメニューの上で離すと pointerup が届かない。ボタンが押されていなければ、離したものとして片付ける
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) {
      release();
      return;
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (first) first.move = Math.max(first.move, Math.hypot(p.x - first.x, p.y - first.y));
    if (pointers.size >= 2) {
      const d = pinchDistance();
      if (pinch > 0 && d > 0) on.onZoom(pinch / d);
      pinch = d;
      return;
    }
    const dx = p.x - px;
    const dy = p.y - py;
    px = p.x;
    py = p.y;
    if (held) on.onDrag(dx, dy);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    const d = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? e.deltaY * LINE_PX : e.deltaY;
    on.onZoom(Math.exp(Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, d)) * WHEEL_RATE));
  };
  const hoverMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && pointers.size === 0) setHover({ x: e.clientX, y: e.clientY });
  };
  const leave = () => setHover(null);

  el.style.cursor = 'grab';
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('pointermove', move);
  window.addEventListener('blur', release);
  el.addEventListener('wheel', wheel, { passive: false });
  el.addEventListener('pointermove', hoverMove);
  el.addEventListener('pointerleave', leave);

  return {
    get held() {
      return held;
    },
    get pressed() {
      return pointers.size > 0;
    },
    get hover() {
      return hover;
    },
    takeHoverChange() {
      const changed = hoverChanged;
      hoverChanged = false;
      return changed;
    },
    dispose() {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('blur', release);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('pointermove', hoverMove);
      el.removeEventListener('pointerleave', leave);
    },
  };
}
