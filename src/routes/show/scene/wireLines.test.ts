import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { coastline } from './layout';
import { extentOf, frameLines, gridLines, wireLines } from './wireLines';
import { createGlitch } from './wireLook';

describe('wireLines', () => {
  it('街・橋・岸・山を、数値の欠けの無い線と面にする', () => {
    const shape = wireLines(makeCity(), coastline());
    for (const data of [shape.strong, shape.weak, gridLines()]) {
      expect(data.length).toBeGreaterThan(0);
      expect(data.length % 6).toBe(0);
      expect(data.every(Number.isFinite)).toBe(true);
    }
    expect(shape.faces.length % 9).toBe(0);
  });

  it('動く船は描かない', () => {
    const city = makeCity();
    const still = { ...city, boxes: city.boxes.filter((b) => b.route === 0) };
    expect(still.boxes.length).toBeLessThan(city.boxes.length);
    expect(wireLines(city, []).faces).toEqual(wireLines(still, []).faces);
  });

  it('枠は、編隊の範囲と海面からの高さに合う', () => {
    const extent = extentOf([-10, 40, 5, 20, 90, -5, 0, 60, 0]);
    expect(extent).toEqual({ low: [-10, 40, -5], high: [20, 90, 5] });
    const ys = new Set(frameLines(extent).filter((_, i) => i % 3 === 1));
    expect([...ys].sort((a, b) => a - b)).toEqual([0, 40, 90]);
  });
});

describe('createGlitch', () => {
  it('短い間に収まり、続けては起きない', () => {
    const glitch = createGlitch(true);
    glitch.hit();
    expect(glitch.value).toBeGreaterThan(0);
    expect(glitch.step(0.5)).toBe(true);
    expect(glitch.value).toBe(0);
    glitch.hit();
    expect(glitch.value).toBe(0);
    expect(glitch.step(0.3)).toBe(false);
    glitch.hit();
    expect(glitch.value).toBeGreaterThan(0);
  });

  it('動きを減らす設定では起きない', () => {
    const glitch = createGlitch(false);
    glitch.hit();
    expect(glitch.value).toBe(0);
  });
});
