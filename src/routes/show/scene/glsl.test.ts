import { describe, expect, it } from 'vitest';
import { screenValue } from './glsl';

const srgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

describe('screenValue', () => {
  it('is plain sRGB up to 0.6', () => {
    for (const v of [0, 0.002, 0.03, 0.18, 0.6]) expect(screenValue(v)).toBeCloseTo(srgb(v), 6);
  });

  it('keeps rising above 0.6 without reaching pure white', () => {
    const values = [0.6, 0.601, 0.8, 1, 1.5, 3].map(screenValue);
    for (let i = 1; i < values.length; i++) expect(values[i]!).toBeGreaterThan(values[i - 1]!);
    expect(values.at(-1)!).toBeLessThan(1);
    // 0.6 の前後で段が付かない
    expect(values[1]! - values[0]!).toBeLessThan(0.001);
  });

  it('treats negative light as black', () => {
    expect(screenValue(-1)).toBe(0);
  });
});
