import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { addLight, type Box, type City, DARK, facing, LAMP, PANELS, polar } from './layout';
import { crosses, litFromSeats } from './sightline';

const box = (azimuth: number, radius: number, more: Partial<Box> = {}): Box => ({
  ...polar(azimuth, radius),
  y: 0,
  w: 40,
  d: 20,
  h: 50,
  yaw: facing(azimuth),
  panel: PANELS.office,
  glow: 1,
  wall: 1,
  emit: DARK,
  route: 0,
  ...more,
});

/** 高さ y の灯を 1 つだけ置いた街で、その灯が残るか */
const kept = (boxes: Box[], azimuth: number, radius: number, y: number, route = 0) => {
  const city: City = { boxes, ridges: [], lights: [] };
  addLight(city, polar(azimuth, radius), y, LAMP.red, 3, { route });
  return litFromSeats(city).length === 1;
};

describe('線と箱', () => {
  const b = box(0, 1000);
  const eye = { x: 0, y: 6, z: 320 };

  it('途中にある箱だけに当たる', () => {
    expect(crosses(eye, { x: 0, y: 20, z: -1200 }, b)).toBe(true);
    expect(crosses(eye, { x: 0, y: 20, z: -900 }, b)).toBe(false);
    expect(crosses(eye, { x: 0, y: 200, z: -1200 }, b)).toBe(false);
    expect(crosses(eye, { x: 120, y: 20, z: -1200 }, b)).toBe(false);
  });

  it('箱の向きに合わせて調べる', () => {
    /** 中心から x だけ横を、まっすぐ奥へ進む線 */
    const passes = (x: number, yaw: number) =>
      crosses({ ...eye, x }, { x, y: 20, z: -1200 }, { ...b, yaw });
    // 幅 40m の箱は左右 20m まで。0.6 ラジアン回すと角が 22m まで出て、直角に回すと 10m までになる
    expect(passes(19, 0)).toBe(true);
    expect(passes(21, 0)).toBe(false);
    expect(passes(21, 0.6)).toBe(true);
    expect(passes(11, Math.PI / 2)).toBe(false);
  });
});

describe('建物に隠れる灯', () => {
  it('手前に高い建物がある灯は置かない。建物より上に出る灯と、手前の灯は残す', () => {
    for (const azimuth of [-30, 0, 45]) {
      const wide = [box(azimuth, 1300, { w: 200 })];
      expect(kept(wide, azimuth, 1500, 30)).toBe(false);
      expect(kept(wide, azimuth, 1500, 90)).toBe(true);
      expect(kept(wide, azimuth, 1250, 30)).toBe(true);
    }
  });

  it('自分の建物に付いている灯と、動く船の灯は残す', () => {
    expect(kept([box(10, 1300)], 10, 1300, 51)).toBe(true);
    expect(kept([box(10, 1300, { w: 200 })], 10, 1500, 30, 1)).toBe(true);
  });

  it('街に残った灯は、どれも半分より多くの席から見える', () => {
    const city = makeCity();
    expect(litFromSeats(city)).toHaveLength(city.lights.length);
    // 岸の街灯の並びと、塔の赤い灯は、まとまった数が残っている
    expect(city.lights.filter((l) => l.y === 7).length).toBeGreaterThan(90);
    expect(city.lights.filter((l) => l.blink > 0).length).toBeGreaterThan(25);
  });
});
