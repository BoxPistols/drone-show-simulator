import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

/** 操作が止まってから URL を書き換えるまでの時間（ミリ秒）。Safari は短い間に何度も書き換えると例外を出す */
const WRITE_DELAY = 400;

/**
 * 画面の状態を URL の ? より後と揃える（再読み込みや共有で同じ画面に戻れる）。
 * 履歴は増やさない。read と write は、毎回同じ関数を渡すこと（ファイルの先頭で定義する）。
 */
export function useUrlState<T extends object>(
  read: (params: URLSearchParams) => T,
  write: (state: T) => URLSearchParams
): [T, (patch: Partial<T>) => void] {
  const [params, setParams] = useSearchParams();
  const inUrl = params.toString();
  const [state, setState] = useState(() => read(params));
  const written = useRef(inUrl);

  // 上のメニューや「戻る」で URL の方が変わったら、画面をそれに合わせる
  useEffect(() => {
    if (inUrl === written.current) return;
    written.current = inUrl;
    setState(read(new URLSearchParams(inUrl)));
  }, [inUrl, read]);

  useEffect(() => {
    const next = write(state).toString();
    if (next === written.current) return;
    const timer = setTimeout(() => {
      written.current = next;
      setParams(next, { replace: true });
    }, WRITE_DELAY);
    return () => clearTimeout(timer);
  }, [state, write, setParams]);

  const patch = useCallback((p: Partial<T>) => setState((prev) => ({ ...prev, ...p })), []);
  return [state, patch];
}
