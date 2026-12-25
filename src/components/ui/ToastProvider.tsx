import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ToastContext, type ToastApi } from './toastContext';

interface Props {
  children: ReactNode;
  /** 消えるまでの時間（ミリ秒）。決めなければ、文の長さから決める */
  duration?: number;
}

/** 読み切れる長さ（ミリ秒）。1 秒に 7 文字ほど読むとして、短い文でも 3.6 秒、長くても 8 秒 */
const readingTime = (msg: string) => Math.min(8000, Math.max(3600, msg.length * 140));

/**
 * Single-toast queue with `role="status"` + `aria-live="polite"` so screen
 * readers announce updates without preempting the user. The container always
 * stays mounted (with empty content) so SR cursors don't lose the live region.
 */
export function ToastProvider({ children, duration }: Props) {
  const [current, setCurrent] = useState<{ msg: string } | null>(null);
  const show = useCallback((msg: string) => setCurrent({ msg }), []);

  // 消えるまでの時間は、知らせが画面に出てから（描いた次のコマから）数える。
  // 呼んだときから数えると、舞台を用意している間のように画面が止まったとき、読む前に消えてしまう
  useEffect(() => {
    if (!current) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        timer = setTimeout(() => setCurrent(null), duration ?? readingTime(current.msg));
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [current, duration]);

  const api = useMemo<ToastApi>(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={current ? 'ui-toast show' : 'ui-toast'}
      >
        {current?.msg ?? ''}
      </div>
    </ToastContext.Provider>
  );
}
