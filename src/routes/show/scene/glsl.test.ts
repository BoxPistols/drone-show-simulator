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

  it('uses the same numbers as the shader', () => {
    // シェーダーに書いてある数を、出てくる順に読む。片方だけを変えるとここで分かる
    const n = TO_SCREEN.match(/\d+\.\d+/g)!.map(Number);
    const [knee, room, fall] = [n[1]!, n[4]!, n[6]!];
    const [slope, gain, gamma, lift, toe] = [n[7]!, n[8]!, n[10]!, n[11]!, n[12]!];
    for (const light of [0.001, 0.02, 0.5, 0.7, 1, 2.5]) {
      const v = Math.min(light, knee) + room * (1 - Math.exp(-Math.max(light - knee, 0) / fall));
      const out = v < toe ? v * slope : gain * v ** (1 / gamma) - lift;
      expect(screenValue(light), String(light)).toBeCloseTo(out, 9);
    }
  });
});
