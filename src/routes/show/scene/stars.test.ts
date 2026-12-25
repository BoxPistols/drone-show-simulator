import { describe, expect, it } from 'vitest';
import { makeStars, STAR_COUNT } from './stars';

const { directions, colors } = makeStars();
const light = Array.from({ length: STAR_COUNT }, (_, i) =>
  Math.max(...colors.subarray(i * 3, i * 3 + 3))
);

describe('makeStars', () => {
  it('keeps every star above the horizon', () => {
    for (let i = 0; i < STAR_COUNT; i++) {
      const [x, y, z] = directions.subarray(i * 3, i * 3 + 3) as unknown as [
        number,
        number,
        number,
      ];
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 5);
      expect(y).toBeGreaterThan(0.05);
    }
  });

  it('starts with the brightest, so that drawing the first half drops the faint ones', () => {
    for (let i = 1; i < STAR_COUNT; i++)
      expect(light[i]!).toBeLessThanOrEqual(light[i - 1]! * 1.15);
  });

  it('has many more faint stars than bright ones', () => {
    // 境を 2.5 倍（1 等級）明るくするごとに、それより明るい星の数は半分より少なくなる
    const brighter = (than: number) => light.filter((v) => v > than).length;
    for (const than of [0.1, 0.25]) {
      expect(brighter(than * 2.5)).toBeLessThan(brighter(than) / 2);
    }
  });

  it('washes out the low sky above the city', () => {
    const mean = (side: number) => {
      const low = light.filter(
        (_, i) => directions[i * 3 + 1]! < 0.35 && directions[i * 3 + 2]! * side > 0.6
      );
      return low.reduce((s, v) => s + v, 0) / low.length;
    };
    expect(mean(-1)).toBeLessThan(mean(1) * 0.75);
  });
});
