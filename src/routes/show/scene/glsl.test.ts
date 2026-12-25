import { describe, expect, it } from 'vitest';
import { screenValue, TO_SCREEN } from './glsl';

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

  it('stays within half a step (1/255) of the lighter formula in the shader', () => {
    // シェーダーに書いてある数を、出てくる順に読む。片方だけを変えるとここで分かる
    const n = TO_SCREEN.match(/\d+\.\d+/g)!.map(Number);
    const [knee, fall, half, room] = [n[1]!, n[3]!, n[5]!, n[7]!];
    const [slope, k1, k2, k3, k4, toe] = [n[9]!, n[10]!, n[11]!, n[12]!, n[13]!, n[14]!];
    for (let light = 0; light < 4; light = light * 1.03 + 0.0002) {
      const t = Math.max(light - knee, 0) / fall;
      const v = Math.min(light, knee) + room - room / (1 + t + half * t * t) ** 4;
      const roots = k1 * v ** 0.5 + k2 * v ** 0.25 - k3 * v ** 0.125 + k4;
      const out = v < toe ? v * slope : roots;
      expect(Math.abs(screenValue(light) - out) * 255, String(light)).toBeLessThan(0.5);
    }
  });
});
