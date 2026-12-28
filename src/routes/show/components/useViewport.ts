import { type RefObject, useEffect, useState } from 'react';
import { NO_SAFE_AREA, type SafeArea } from './hudLayout';

export interface Viewport {
  width: number;
  height: number;
  safe: SafeArea;
}

/**
 * 画面の大きさと、切り欠きやホームバーの幅。
 * env(safe-area-inset-*) は JS から直接読めないので、それを padding に持つ見えない要素（probe）の計算値を読む。
 */
export function useViewport(probeRef: RefObject<HTMLElement | null>): Viewport {
  const [viewport, setViewport] = useState<Viewport>(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    safe: NO_SAFE_AREA,
  }));

  useEffect(() => {
    const read = () => {
      const probe = probeRef.current;
      const style = probe ? getComputedStyle(probe) : null;
      const px = (v: string | undefined) => Math.round(parseFloat(v ?? '') || 0);
      const next: Viewport = {
        width: window.innerWidth,
        height: window.innerHeight,
        safe: {
          top: px(style?.paddingTop),
          right: px(style?.paddingRight),
          bottom: px(style?.paddingBottom),
          left: px(style?.paddingLeft),
        },
      };
      setViewport((prev) => (sameViewport(prev, next) ? prev : next));
    };
    read();
    window.addEventListener('resize', read);
    return () => window.removeEventListener('resize', read);
  }, [probeRef]);

  return viewport;
}

function sameViewport(a: Viewport, b: Viewport): boolean {
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.safe.top === b.safe.top &&
    a.safe.right === b.safe.right &&
    a.safe.bottom === b.safe.bottom &&
    a.safe.left === b.safe.left
  );
}
