import { describe, expect, it } from 'vitest';
import { averageLight, bakeGroundLights, GROUND_M, GROUND_SIZE } from './groundLights';

describe('averageLight', () => {
  it('averages each color over the pixels, and leaves the alpha out', () => {
    const image = new Uint8Array([255, 0, 51, 255, 0, 0, 51, 255]);
    const [r, g, b] = averageLight(image);
    expect(r).toBeCloseTo(0.5, 6);
    expect(g).toBe(0);
    expect(b).toBeCloseTo(0.2, 6);
  });

  it('is far darker than one street lamp, because the lamps are sparse', () => {
    const image = bakeGroundLights();
    const average = averageLight(image);
    const brightest = image.reduce((max, v, i) => (i % 4 < 3 && v > max ? v : max), 0) / 255;
    for (const v of average) {
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(brightest / 20);
    }
  });
});

describe('bakeGroundLights', () => {
  it('has pixels fine enough to tell the lamps of a street apart', () => {
    // 街灯の間隔は約 36m。1 画素がその 1/10 より粗いと、並びが線に見えてしまう
    expect(GROUND_M / GROUND_SIZE).toBeLessThan(3.6);
  });
});
