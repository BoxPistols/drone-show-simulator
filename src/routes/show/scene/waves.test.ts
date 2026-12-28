import { describe, expect, it } from 'vitest';
import { bakeWaves } from './waves';

const SIZE = 64;
const image = bakeWaves(SIZE);
const at = (x: number, y: number, ch: number) => image[(y * SIZE + x) * 4 + ch]!;

describe('bakeWaves', () => {
  it('repeats without a seam', () => {
    let inside = 0;
    let across = 0;
    for (let i = 0; i < SIZE; i++) {
      for (const ch of [0, 1, 2]) {
        for (let j = 1; j < SIZE; j++)
          inside = Math.max(inside, Math.abs(at(j, i, ch) - at(j - 1, i, ch)));
        across = Math.max(across, Math.abs(at(0, i, ch) - at(SIZE - 1, i, ch)));
        across = Math.max(across, Math.abs(at(i, 0, ch) - at(i, SIZE - 1, ch)));
      }
    }
    expect(across).toBeLessThanOrEqual(inside * 1.2);
  });

  it('is level on average and rarely clips', () => {
    let clipped = 0;
    const sum = [0, 0];
    for (let i = 0; i < SIZE * SIZE; i++) {
      for (const ch of [0, 1]) {
        const v = image[i * 4 + ch]!;
        sum[ch]! += v;
        if (v === 0 || v === 255) clipped++;
      }
    }
    for (const s of sum) expect(s / (SIZE * SIZE)).toBeCloseTo(128, 0);
    expect(clipped).toBeLessThan(SIZE * SIZE * 0.01);
  });

  it('is the same picture every time', () => {
    expect(bakeWaves(SIZE)).toEqual(image);
  });
});
