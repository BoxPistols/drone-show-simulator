import { describe, expect, it } from 'vitest';
import { SKY_KEYS } from '~/types/formations';
import { skySample } from './skySample';

/** 見本の色を [赤, 緑, 青]（0〜255）の並びで取り出す。上の端から地平へ */
const colorsOf = (css: string) =>
  [...css.matchAll(/rgb\((\d+) (\d+) (\d+)\)/g)].map((m) => m.slice(1).map(Number));
const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);

describe('skySample', () => {
  it('is darkest at the top and clearly brighter near the horizon in every sky', () => {
    for (const key of SKY_KEYS) {
      const [top, ...rest] = colorsOf(skySample(key)).map(sum);
      expect(rest.length).toBeGreaterThan(1);
      for (const level of rest) expect(level).toBeGreaterThan(top!);
      expect(rest.at(-1)).toBeGreaterThan(top! * 1.5);
    }
  });

  it('shows the warm glow of dusk and dawn that the night does not have', () => {
    const horizon = (key: (typeof SKY_KEYS)[number]) => colorsOf(skySample(key)).at(-1)!;
    const redness = (c: readonly number[]) => c[0]! - c[2]!;
    expect(redness(horizon('twilight'))).toBeGreaterThan(redness(horizon('night')) + 20);
    expect(redness(horizon('dawn'))).toBeGreaterThan(redness(horizon('night')) + 20);
  });
});
