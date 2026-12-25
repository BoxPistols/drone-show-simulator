import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { THUMB, thumbPath } from './thumb';

describe('形の小さな絵', () => {
  it.each(FORMATIONS.map((f) => f.id))('%s が、余白を残して枠いっぱいに収まる', (id) => {
    const at = Array.from(thumbPath(id).matchAll(/M(-?[\d.]+) (-?[\d.]+)h0/g), (m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(at.length).toBeGreaterThan(300);
    const sides = [0, 1].map((k) => {
      const v = at.map((p) => p[k]!);
      const [low, high] = [Math.min(...v), Math.max(...v)];
      expect(low).toBeGreaterThanOrEqual(5);
      expect(high).toBeLessThanOrEqual(THUMB - 5);
      // 枠の中央に置く
      expect((low + high) / 2).toBeCloseTo(THUMB / 2, 0);
      return high - low;
    });
    expect(Math.max(...sides)).toBeCloseTo(THUMB - 10, 0);
  });
});
