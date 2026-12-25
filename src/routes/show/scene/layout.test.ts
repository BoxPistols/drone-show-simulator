import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { landEnd, SHORE, shoreRadius, townShare } from './layout';

/** もやに隠れて、陸と海の色の差が見えなくなる距離 m */
const HIDDEN = 25_000;
const range = (from: number, to: number) =>
  Array.from({ length: Math.round((to - from) * 4) + 1 }, (_, i) => from + i / 4);

describe('the shape of the bay', () => {
  it('leaves open sea behind the audience', () => {
    for (const az of [...range(-180, SHORE.cape - 0.25), ...range(94, 180)]) {
      expect(shoreRadius(az)).toBeGreaterThan(HIDDEN);
    }
  });

  it('has the sea again behind the cape', () => {
    for (const az of range(SHORE.cape, SHORE.strait - 12)) {
      const depth = landEnd(az) - shoreRadius(az);
      expect(depth).toBeGreaterThan(90);
      expect(depth).toBeLessThan(800);
    }
  });

  it('keeps the hills of the cape on land', () => {
    const hills = makeCity().ridges.find((r) => r.points[0]![0] === SHORE.cape)!;
    for (const [az, height] of hills.points) {
      if (height < 1) continue;
      expect(hills.radius).toBeGreaterThan(shoreRadius(az));
      expect(hills.radius).toBeLessThan(landEnd(az));
    }
  });

  it('runs the land behind the city into the haze', () => {
    for (const az of range(SHORE.strait + 1, SHORE.cityRight + 34)) {
      expect(landEnd(az)).toBeGreaterThan(HIDDEN);
    }
  });

  it('lights the city but not the cape', () => {
    for (const az of range(SHORE.cityLeft, SHORE.cityRight)) expect(townShare(az)).toBe(1);
    for (const az of range(SHORE.cape, SHORE.strait - 2)) expect(townShare(az)).toBe(0);
    expect(townShare(SHORE.cityRight + 34)).toBe(0);
  });
});
