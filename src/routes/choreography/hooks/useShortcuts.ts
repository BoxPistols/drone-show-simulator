import { useEffect } from 'react';
import { isImeKey } from '~/hooks/ime';
import { useLatestRef } from '~/hooks/useLatestRef';

interface Handlers {
  undo: () => void;
  redo: () => void;
  save: () => void;
  togglePlay: () => void;
}

/** 文字を打つ欄。ここでは「元に戻す」を、打った文字に対するブラウザの操作に任せる */
function isTextField(el: HTMLElement | null): boolean {
  if (!el) return false;
  if (el.isContentEditable || el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && !['range', 'file', 'button'].includes(el.type);
}

/** スペースキーを自分で使う部品 */
const CONTROLS = 'button, a[href], input, select, textarea, [role="slider"], [role="menu"]';

/**
 * ページ全体のキー操作。Ctrl（⌘）+Z / Shift+Z / Y で元に戻す・やり直す、Ctrl（⌘）+S で保存、
 * ボタンなどを選んでいないときのスペースで再生・一時停止。ダイアログを開いている間は効かない。
 */
export function useShortcuts(handlers: Handlers): void {
  const latest = useLatestRef(handlers);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || isImeKey(e)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      const h = latest.current;
      const key = e.key.toLowerCase(); // Shift を押している間は「Z」が届く
      if ((e.metaKey || e.ctrlKey) && !e.altKey) {
        if (key === 's') {
          e.preventDefault();
          if (!e.repeat) h.save();
        } else if (isTextField(el)) {
          return;
        } else if (key === 'z') {
          e.preventDefault();
          if (e.shiftKey) h.redo();
          else h.undo();
        } else if (key === 'y') {
          e.preventDefault();
          h.redo();
        }
      } else if (key === ' ' && !el?.closest(CONTROLS)) {
        e.preventDefault();
        if (!e.repeat) h.togglePlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [latest]);
}
