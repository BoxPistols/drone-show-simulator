import { describe, expect, it } from 'vitest';
import { nextIndex } from './gridNav';

describe('nextIndex', () => {
  // 10 個を 1 行 4 つで並べた形（最後の行は 2 つ）
  const go = (key: string, at: number) => nextIndex(key, at, 10, 4);

  it('左右は 1 つずつ動き、端で止まる', () => {
    expect(go('ArrowRight', 3)).toBe(4);
    expect(go('ArrowRight', 9)).toBe(9);
    expect(go('ArrowLeft', 4)).toBe(3);
    expect(go('ArrowLeft', 0)).toBe(0);
  });

  it('上下は同じ列へ動く。下の行が途中で終わっていたら最後の 1 つへ', () => {
    expect(go('ArrowDown', 1)).toBe(5);
    expect(go('ArrowUp', 5)).toBe(1);
    expect(go('ArrowDown', 7)).toBe(9);
    expect(go('ArrowDown', 9)).toBe(9);
    expect(go('ArrowUp', 2)).toBe(2);
  });

  it('PageUp / PageDown は行をまとめて動き、範囲の外へは出ない', () => {
    expect(nextIndex('PageDown', 1, 660, 20, 6)).toBe(121);
    expect(nextIndex('PageUp', 121, 660, 20, 6)).toBe(1);
    expect(nextIndex('PageUp', 41, 660, 20, 6)).toBe(1);
    expect(nextIndex('PageDown', 600, 660, 20, 6)).toBe(659);
  });

  it('Home / End は最初と最後へ', () => {
    expect(go('Home', 6)).toBe(0);
    expect(go('End', 6)).toBe(9);
  });

  it('縦 1 列の一覧では左右を使わない', () => {
    expect(nextIndex('ArrowRight', 2, 10, 1)).toBeNull();
    expect(nextIndex('ArrowDown', 2, 10, 1)).toBe(3);
    expect(nextIndex('ArrowUp', 0, 10, 1)).toBe(0);
  });

  it('関係の無いキーと空の一覧では何もしない', () => {
    expect(go('a', 2)).toBeNull();
    expect(nextIndex('ArrowDown', 0, 0, 4)).toBeNull();
  });
});
