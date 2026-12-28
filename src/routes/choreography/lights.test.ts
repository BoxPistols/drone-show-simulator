import { describe, expect, it } from 'vitest';
import { DRONE_COUNT, formationColors } from '~/lib/formations';
import { lightsOf } from './lights';
import { initialFormations } from './store';

const [sphere, , , , bear] = initialFormations();

/** 白く光る機体（熊では両目と口のまわり）の割合 */
const whites = (colors: Float32Array) => {
  let n = 0;
  for (let o = 0; o < colors.length; o += 3) {
    if (Math.min(colors[o]!, colors[o + 1]!, colors[o + 2]!) > 0.6) n++;
  }
  return n / (colors.length / 3);
};

describe('演目の光', () => {
  it('全機で飛ぶ演目では、観賞ページと同じ色になる', () => {
    const expected = new Float32Array(DRONE_COUNT * 3);
    formationColors(4, 'formation', expected);
    expect(lightsOf(bear!).colors).toEqual(expected);
  });

  it('機数を減らすと、出番のある機体の分だけになり、熊の目の白さは残る', () => {
    const half = lightsOf({ ...bear!, drones: 330 });
    expect(half.sprites).toHaveLength(330);
    expect(half.colors).toHaveLength(330 * 3);
    const full = whites(lightsOf(bear!).colors);
    expect(full).toBeGreaterThan(0.05);
    expect(Math.abs(whites(half.colors) - full)).toBeLessThan(0.05);
  });

  it('光の色を選ぶと、その配色に替わる', () => {
    const expected = new Float32Array(DRONE_COUNT * 3);
    formationColors(0, 'ember', expected);
    const picked = lightsOf({ ...sphere!, paletteOverride: 'ember' }).colors;
    expect(picked).toEqual(expected);
    expect(picked).not.toEqual(lightsOf(sphere!).colors);
  });

  it('同じ演目は 1 回だけ計算する', () => {
    expect(lightsOf(sphere!)).toBe(lightsOf(sphere!));
  });
});
