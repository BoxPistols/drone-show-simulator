import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { formationHeight } from './formationHeight';

describe('formationHeight', () => {
  it('finds the lowest and highest drone from the y values', () => {
    expect(formationHeight(new Float32Array([0, 12, 99, 5, 80, -200, 1, 40, 0]))).toEqual({
      low: 12,
      high: 80,
    });
  });
  it('returns 0 for an empty shape', () => {
    expect(formationHeight(new Float32Array())).toEqual({ low: 0, high: 0 });
  });
  it('every act flies above the sea', () => {
    for (const f of FORMATIONS) {
      const { low, high } = formationHeight(f.targets);
      expect(low).toBeGreaterThan(0);
      expect(high).toBeGreaterThan(low);
    }
  });
});
