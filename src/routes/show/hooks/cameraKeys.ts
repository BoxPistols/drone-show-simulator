/**
 * キーボードで視点を動かす。ドラッグとホイールでできることを、キーだけでもできるようにする。
 *
 * - Shift ＋ 矢印：その向きへカメラが回る（機体目線では、その向きを見る）
 * - PageUp / PageDown：近づく / 離れる（機体目線では画角）
 * - Home：既定の構図へ戻る
 *
 * 矢印だけを押したときは演目の移動（ページのショートカット）なので、ここでは扱わない
 */
import type { PointerHandlers } from './pointerInput';

/** 1 回押すごとの回転を、ドラッグの長さに換算した値（px）。押し続けると 1 秒に約 30 回届く */
const TURN_PX = 12;
/** 1 回押すごとの、距離や画角の倍率 */
const ZOOM_STEP = 1.08;

/** 絵は矢印と逆へ流れるので、ドラッグの向きは矢印の逆になる */
const TURNS: Readonly<Record<string, readonly [dx: number, dy: number]>> = {
  ArrowLeft: [TURN_PX, 0],
  ArrowRight: [-TURN_PX, 0],
  ArrowUp: [0, TURN_PX],
  ArrowDown: [0, -TURN_PX],
};
const ZOOMS: Readonly<Record<string, number>> = { PageUp: 1 / ZOOM_STEP, PageDown: ZOOM_STEP };

/** 矢印や PageUp を自分で使う部品。フォーカスがこの中にあるときは手を出さない */
const BUSY = [
  'input',
  'textarea',
  'select',
  'dialog',
  '[contenteditable]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="radiogroup"]',
  '[role="tablist"]',
  '[role="listbox"]',
  '[role="menu"]',
].join(',');

export interface CameraKeyHandlers extends Pick<PointerHandlers, 'onDrag' | 'onZoom'> {
  /** 既定の構図へ戻す */
  onHome: () => void;
}

/** 中身を送れる欄の中か（PageUp / PageDown / Home は、その欄を送るために使う） */
function inScroller(el: Element): boolean {
  for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) {
      return true;
    }
  }
  return false;
}

/** 聞き始める。返り値を呼ぶとやめる */
export function listenCameraKeys(on: CameraKeyHandlers): () => void {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target instanceof Element ? e.target : document.body;
    if (target.closest(BUSY)) return;
    const turn = e.shiftKey ? TURNS[e.key] : undefined;
    const zoom = ZOOMS[e.key];
    if (turn) on.onDrag(...turn);
    else if ((zoom === undefined && e.key !== 'Home') || inScroller(target)) return;
    else if (zoom !== undefined) on.onZoom(zoom);
    else on.onHome();
    e.preventDefault();
    // 同じ矢印を使うページのショートカット（前後の演目へ）まで届かせない
    e.stopPropagation();
  };
  // ページのショートカットより先に受け取るため、上から下りてくる段階（capture）で聞く
  window.addEventListener('keydown', onKeyDown, true);
  return () => window.removeEventListener('keydown', onKeyDown, true);
}
