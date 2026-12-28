import { useCallback, useEffect, useState } from 'react';

/** 全画面にしているか。できない環境（iPhone の Safari など）では null */
export function useFullscreen(): { active: boolean | null; toggle: () => void } {
  const supported = typeof document !== 'undefined' && document.fullscreenEnabled;
  const [active, setActive] = useState(() => supported && document.fullscreenElement !== null);

  useEffect(() => {
    if (!supported) return;
    const onChange = () => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [supported]);

  const toggle = useCallback(() => {
    if (!document.fullscreenEnabled) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else {
      void document.documentElement.requestFullscreen().catch(() => {
        /* 利用者の操作が要る・許可されていない場合は何もしない */
      });
    }
  }, []);

  return { active: supported ? active : null, toggle };
}
