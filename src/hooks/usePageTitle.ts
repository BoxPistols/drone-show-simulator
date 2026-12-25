import { useEffect } from 'react';

let baseTitle: string | null = null;

/** ブラウザーのタブの題名を変える。name が無ければ index.html に書いた題名に戻す */
export function usePageTitle(name?: string): void {
  useEffect(() => {
    baseTitle ??= document.title;
    document.title = name ? `${name} — 星群` : baseTitle;
  }, [name]);
}
