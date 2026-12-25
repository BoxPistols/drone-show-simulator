import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ToastContext, type ToastApi } from './toastContext';

interface ToastEntry {
  id: number;
  msg: string;
}

interface Props {
  children: ReactNode;
  /** 消えるまでの時間（ミリ秒）。1 行の知らせを読み切れる長さにする */
  duration?: number;
}

/**
 * Single-toast queue with `role="status"` + `aria-live="polite"` so screen
 * readers announce updates without preempting the user. The container always
 * stays mounted (with empty content) so SR cursors don't lose the live region.
 */
export function ToastProvider({ children, duration = 3600 }: Props) {
  const [current, setCurrent] = useState<ToastEntry | null>(null);
  const idRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (msg: string) => {
      idRef.current += 1;
      const next: ToastEntry = { id: idRef.current, msg };
      setCurrent(next);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        setCurrent((prev) => (prev?.id === next.id ? null : prev));
      }, duration);
    },
    [duration]
  );

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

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
