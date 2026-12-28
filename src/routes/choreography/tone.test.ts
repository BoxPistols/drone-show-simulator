import { describe, expect, it } from 'vitest';
import { screenValue } from '~/routes/show/scene/glsl';
import { toneTable } from './tone';

describe('明るさの表', () => {
  it('観賞ページの式と、画面の 1 段より細かく一致する', () => {
    const tone = toneTable(3);
    for (const light of [0.02, 0.1, 0.5, 0.9, 1.4, 2.9]) {
      expect(Math.abs(tone(light) - 255 * screenValue(light)), String(light)).toBeLessThan(1);
    }
  });

  it('範囲を超えた明るさは、上限の値になる', () => {
    const tone = toneTable(0.08);
    expect(tone(5)).toBe(tone(0.08));
    expect(tone(0)).toBe(0);
  });
});
