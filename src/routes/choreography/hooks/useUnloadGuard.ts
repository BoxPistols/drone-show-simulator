import { useEffect } from 'react';

/** 保存していない変更があるとき、ページを閉じる前にブラウザの確認を出す */
export function useUnloadGuard(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 文は使われないが、入れておかないと確認を出さないブラウザがある
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [active]);
}
