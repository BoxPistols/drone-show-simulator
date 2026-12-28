import { useLayoutEffect, useSyncExternalStore } from 'react';
import { createThemeStore, type ThemeChoice, type ThemeSnapshot, type ThemeStore } from './theme';

let shared: ThemeStore | null = null;

/** 画面全体で 1 つだけ持つ。最初に使われたときに作る（テストで import しただけでは window に触らない） */
function themeStore(): ThemeStore {
  shared ??= createThemeStore(window);
  return shared;
}

const subscribe = (listener: () => void) => themeStore().subscribe(listener);
const getSnapshot = () => themeStore().get();
const setChoice = (choice: ThemeChoice) => themeStore().setChoice(choice);

export function useTheme(): ThemeSnapshot & { setChoice: (choice: ThemeChoice) => void } {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot);
  return { ...snapshot, setChoice };
}

/**
 * この部品が画面にある間、明暗の選択に関わらず暗い表示にする（観賞ページの夜景の舞台用）。
 * ページの外側に出るもの（トースト・ダイアログ・画面の端の地の色）もまとめて暗くなる。
 */
export function useDarkStage(): void {
  // 描画の後だと、明るい画面が一瞬見える
  useLayoutEffect(() => {
    themeStore().setStage(true);
    return () => themeStore().setStage(false);
  }, []);
}
