import { useCallback, useEffect, useRef, useState } from 'react';
import { useLatestRef } from './useLatestRef';

/** 保存できなかったときの知らせ */
export const SAVE_FAILED =
  '保存できませんでした。ブラウザの保存領域がいっぱいか、保存を使えない設定です';

/** 保存の文字列を読む。無い・壊れている・validate に合わないときは undefined */
function parse<T>(
  raw: string | null,
  validate: ((value: unknown) => value is T) | undefined
): T | undefined {
  if (raw === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return validate && !validate(parsed) ? undefined : (parsed as T);
  } catch {
    return undefined;
  }
}

/**
 * useState that persists to localStorage under `key`. Falls back to `initial`
 * if storage is unavailable (private mode, SSR) or the parsed value fails the
 * optional `validate` predicate.
 *
 * ほかのタブが書いた内容は `storage` の知らせで取り込む。取り込まないと、後から変えたタブが
 * 古い中身ごと書いて、相手の変更を消してしまう。書き込むのは値を変えたときだけで、
 * 変える関数は、書き込めたら true を返す（書けなくても、開いている間は値を使える）。
 */
export function usePersistedState<T>(
  key: string,
  initial: T,
  validate?: (value: unknown) => value is T
): [T, (next: T | ((prev: T) => T)) => boolean] {
  const [value, setValue] = useState<T>(() => {
    if (typeof window === 'undefined') return initial;
    try {
      return parse(window.localStorage.getItem(key), validate) ?? initial;
    } catch {
      return initial;
    }
  });
  /** いちばん新しい値。続けて変えたときも、前の変更の上に重ねる */
  const latest = useRef(value);
  const read = useLatestRef({ initial, validate });

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      // key が null なのは、ほかのタブが保存を丸ごと消したとき
      if (e.key !== key && e.key !== null) return;
      const { initial: empty, validate: ok } = read.current;
      const next = e.newValue === null ? empty : parse(e.newValue, ok);
      if (next === undefined) return;
      latest.current = next;
      setValue(next);
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key, read]);

  const set = useCallback(
    (next: T | ((prev: T) => T)): boolean => {
      latest.current = typeof next === 'function' ? (next as (p: T) => T)(latest.current) : next;
      setValue(latest.current);
      try {
        window.localStorage.setItem(key, JSON.stringify(latest.current));
        return true;
      } catch {
        return false; // 保存領域がいっぱいか、保存を使えない設定
      }
    },
    [key]
  );

  return [value, set];
}
