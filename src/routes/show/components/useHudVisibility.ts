import { type RefObject, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { useLatestRef } from '~/hooks/useLatestRef';
import { HUD_IDLE_MS, type HudMode, hudReducer, POINTER_SLOP_PX } from './hudVisibility';
import { focusKind, normalizeKey } from './shortcuts';

interface Options {
  /** 観賞ページの全体。この中の部品にフォーカスがある間は消さない */
  rootRef: RefObject<HTMLElement | null>;
  /** 消さない理由があるか（一時停止中・設定やヘルプを開いている・舞台を描けない・自動で隠す設定が切） */
  hold: boolean;
}

export interface HudVisibility {
  mode: HudMode;
  /** 利用者が自分で出し入れする（h キー） */
  toggle: () => void;
  /** 必ず出す */
  reveal: () => void;
  /** 消えていた操作欄を呼び戻しただけのタップか。その指では機体を選ばせない */
  isWakeTap: () => boolean;
  /** マウスや指で押したために付いただけのフォーカスか */
  isSoftFocus: (target: EventTarget | null) => boolean;
}

const MODIFIER_KEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']);

/**
 * 操作欄とメニューの出し入れ。再生中に HUD_IDLE_MS のあいだ操作が無ければ消し、
 * マウス・指・キー・フォーカスで戻す。消えていても DOM には残るので、読み上げと Tab では使える。
 */
export function useHudVisibility({ rootRef, hold }: Options): HudVisibility {
  const [mode, dispatch] = useReducer(hudReducer, 'shown');
  const modeRef = useLatestRef(mode);
  const lastActivity = useRef(0);
  const wakeTap = useRef(false);
  const softFocus = useRef<EventTarget | null>(null);
  /** 部品にキーボードのフォーカスがあるか（押しただけのフォーカスは数えない） */
  const [focusInside, setFocusInside] = useState(false);

  useEffect(() => {
    let byPointer = false;
    let lastX = 0;
    let lastY = 0;

    const activity = () => {
      lastActivity.current = performance.now();
      // 動かすたびに dispatch しない（pointermove は 1 秒に数百回来る）
      if (modeRef.current === 'idle') dispatch('activity');
    };

    const onPointerDown = (e: PointerEvent) => {
      byPointer = true;
      const finger = e.pointerType === 'touch' || e.pointerType === 'pen';
      // 指には「動かすだけ」が無いので、消えているときの最初のタップは呼び戻しだけに使う
      wakeTap.current = finger && modeRef.current !== 'shown';
      if (wakeTap.current) dispatch('reveal');
      activity();
    };
    const onPointerMove = (e: PointerEvent) => {
      const moved = Math.abs(e.screenX - lastX) + Math.abs(e.screenY - lastY);
      if (moved < POINTER_SLOP_PX) return;
      lastX = e.screenX;
      lastY = e.screenY;
      activity();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (MODIFIER_KEYS.has(e.key)) return;
      byPointer = false;
      // OS やブラウザのショートカット（画面の撮影など）では呼び戻さない
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // h は出し入れそのものなので、ここで先に出してしまわない
      if (normalizeKey(e) === 'h' && focusKind(e.target) !== 'text') {
        lastActivity.current = performance.now();
        return;
      }
      activity();
    };
    const onFocusIn = (e: FocusEvent) => {
      const root = rootRef.current;
      if (!root || !(e.target instanceof Node) || !root.contains(e.target)) return;
      // 文字を打つ欄と、設定（音量をつまんだあと矢印で細かく動かす）やメニューの中は、
      // マウスで開いてもキーを使うので「押しただけ」にしない
      const inPanel =
        e.target instanceof Element && e.target.closest('[role="dialog"], [role="menu"]') !== null;
      const soft = byPointer && !inPanel && focusKind(e.target) !== 'text';
      softFocus.current = soft ? e.target : null;
      setFocusInside(!soft);
      if (!soft) dispatch('reveal');
    };
    const onFocusOut = (e: FocusEvent) => {
      softFocus.current = null;
      const next = e.relatedTarget;
      if (!(next instanceof Node) || !rootRef.current?.contains(next)) setFocusInside(false);
    };
    const onClick = (e: MouseEvent) => {
      const root = rootRef.current;
      // detail 0 はキーボードや読み上げソフトからの「押す」。指のタップではないので通す
      if (!wakeTap.current || e.detail === 0) return;
      if (!root || !(e.target instanceof Node) || !root.contains(e.target)) return;
      // 見えていないボタンを、呼び戻しのタップで押してしまわないようにする
      wakeTap.current = false;
      e.preventDefault();
      e.stopPropagation();
    };

    // 途中の部品が伝播を止めても数えられるよう、capture で受ける
    const opts = { capture: true, passive: true } as const;
    window.addEventListener('pointerdown', onPointerDown, opts);
    window.addEventListener('pointermove', onPointerMove, opts);
    window.addEventListener('wheel', activity, opts);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('focusout', onFocusOut);
    window.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('wheel', activity, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('click', onClick, true);
    };
  }, [rootRef, modeRef]);

  // 操作の無い時間を測る。留める理由が無くなった時点から数え直す
  const holding = hold || focusInside;
  useEffect(() => {
    if (holding || mode !== 'shown') return;
    lastActivity.current = performance.now();
    let id = 0;
    const check = () => {
      const rest = HUD_IDLE_MS - (performance.now() - lastActivity.current);
      if (rest <= 0) dispatch('timeout');
      else id = window.setTimeout(check, rest);
    };
    id = window.setTimeout(check, HUD_IDLE_MS);
    return () => window.clearTimeout(id);
  }, [holding, mode]);

  // 操作のないまま留める理由ができたとき（描画できなくなったなど）は、隠れたままにしない
  useEffect(() => {
    if (hold && modeRef.current === 'idle') dispatch('activity');
  }, [hold, modeRef]);

  const toggle = useCallback(() => dispatch('toggle'), []);
  const reveal = useCallback(() => dispatch('reveal'), []);
  const isWakeTap = useCallback(() => wakeTap.current, []);
  const isSoftFocus = useCallback(
    (target: EventTarget | null) => target !== null && softFocus.current === target,
    []
  );
  return { mode, toggle, reveal, isWakeTap, isSoftFocus };
}
