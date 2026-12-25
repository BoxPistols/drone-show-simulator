import { useEffect } from 'react';
import { useLatestRef } from '~/hooks/useLatestRef';
import { isWidgetKey, normalizeKey, type ShortcutCommand, shortcutFor } from './shortcuts';

interface Options {
  /** 演目の数（数字キーの範囲） */
  actCount: number;
  /** マウスや指で押したために付いただけのフォーカスか */
  isSoftFocus: (target: EventTarget | null) => boolean;
  run: (command: ShortcutCommand) => void;
}

/** ページ全体のキー操作。フォーカスのある部品が使うキーには手を出さない（判断は shortcutFor） */
export function useShortcuts(options: Options): void {
  const latest = useLatestRef(options);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { actCount, isSoftFocus, run } = latest.current;
      const softFocus = isSoftFocus(e.target);
      const command = shortcutFor(e, { softFocus, actCount });
      if (command === null) return;
      e.preventDefault();
      // 押しただけのボタンが、同じ Space でもう一度押されないようにフォーカスを外す
      if (softFocus && isWidgetKey(normalizeKey(e)) && e.target instanceof HTMLElement) {
        e.target.blur();
      }
      run(command);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [latest]);
}
