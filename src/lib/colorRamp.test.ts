import { describe, expect, it } from 'vitest';
import {
  RAMP_STEPS,
  buildRamp,
  hexToLinear,
  linearToSrgb,
  sampleRamp,
  srgbToLinear,
} from './colorRamp';

const sample = (ramp: Float32Array, u: number) => {
  const out = new Float32Array(3);
  sampleRamp(ramp, u, out, 0);
  return [...out];
};

describe('sRGB と線形の値の変換', () => {
  it('行って戻ると元の値になり、両端は 0 と 1 のまま', () => {
    for (const v of [0, 0.02, 0.2, 0.5, 0.9, 1]) {
      expect(linearToSrgb(srgbToLinear(v))).toBeCloseTo(v, 6);
    }
    expect(srgbToLinear(0.5)).toBeCloseTo(0.214, 3);
  });

  it('#rrggbb を線形の RGB に直す', () => {
    expect(hexToLinear('#ffffff')).toEqual([1, 1, 1]);
    const [r, g, b] = hexToLinear('#ff8000');
    expect(r).toBe(1);
    expect(g).toBeCloseTo(0.2159, 3);
    expect(b).toBe(0);
  });
});

describe('buildRamp / sampleRamp', () => {
  it('両端と中の色は、渡した色そのもの', () => {
    const hexes = ['#2563ff', '#6ed3e6', '#f2fdff'];
    const ramp = buildRamp(hexes);
    expect(ramp).toHaveLength(RAMP_STEPS * 3);
    [0, 0.5, 1].forEach((u, i) => {
      const want = hexToLinear(hexes[i]!);
      sample(ramp, u).forEach((v, c) => expect(v).toBeCloseTo(want[c]!, 1));
    });
  });

  it('途中の色が濁らない（青と黄の間が灰色に沈まない）', () => {
    const [r, g, b] = sample(buildRamp(['#1040ff', '#ffe040']), 0.5) as [number, number, number];
    const bright = Math.max(r, g, b);
    expect((bright - Math.min(r, g, b)) / bright).toBeGreaterThan(0.15);
  });

  it('隣の段との差が小さく、範囲の外は端の色になる', () => {
    const ramp = buildRamp(['#000000', '#ffffff']);
    for (let i = 3; i < ramp.length; i++) {
      expect(linearToSrgb(ramp[i]!) - linearToSrgb(ramp[i - 3]!)).toBeLessThan(0.025);
    }
    expect(sample(ramp, -1)).toEqual(sample(ramp, 0));
    expect(sample(ramp, 2)).toEqual(sample(ramp, 1));
  });
});
