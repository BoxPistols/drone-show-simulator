import { useSyncExternalStore } from 'react';

/**
 * 1 つの値を、必要な部品だけに配る小さな入れ物。
 * 舞台のループは 1 秒に約 5 回、再生位置や FPS を返してくる。これを ShowPage の state に置くと
 * ページ全体が毎回描き直されるので、ここに置いて、使う部品だけが購読する。
 */
export interface Store<T> {
  get: () => T;
  set: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(value, next)) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** 選び出した値（数値や文字列）が変わったときだけ描き直す。毎回新しい配列や物を返す関数は渡さない */
export function useStoreValue<T, S extends string | number | boolean | null>(
  store: Store<T>,
  select: (value: T) => S
): S {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}
