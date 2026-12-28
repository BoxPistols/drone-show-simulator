import { describe, expect, it } from 'vitest';
import { SKIES } from '~/lib/formations';
import type { SkyKey } from '~/types/formations';
import { screenValue } from './glsl';
import {
  bakeSky,
  deepWater,
  elevationAt,
  type Rgb,
  SKY_H,
  SKY_W,
  skyColor,
  wrapDegrees,
} from './sky';

const KEYS: SkyKey[] = ['night', 'twilight', 'dawn'];
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

describe('deepWater', () => {
  it('水の中から返る光は、夜明けと黄昏では夜より明るい（真下を見たときに黒く抜けない）', () => {
    const [night, twilight, dawn] = KEYS.map((key) => luminance(deepWater(key)));
    expect(dawn!).toBeGreaterThan(night! * 2);
    expect(twilight!).toBeGreaterThan(night!);
    for (const key of KEYS) {
      const [r, g, b] = deepWater(key);
      // どの空でも、頭の上の空より暗い。海が自分で光っては見えない
      expect(luminance([r, g, b])).toBeLessThan(luminance(skyColor(key, 0, 90)));
    }
  });
});

describe('skyColor', () => {
  it('is warmer and brighter above the city than over the open sea at night', () => {
    const city = skyColor('night', 0, 1);
    const offing = skyColor('night', 180, 1);
    expect(luminance(city)).toBeGreaterThan(luminance(offing) * 2);
    expect(city[0]).toBeGreaterThan(city[2]);
    expect(offing[2]).toBeGreaterThan(offing[0]);
  });

  it('is dark blue overhead at night', () => {
    const zenith = skyColor('night', 0, 90);
    expect(zenith[2]).toBeGreaterThan(zenith[0] * 2);
    expect(luminance(zenith)).toBeLessThan(0.005);
  });

  it.each([
    ['twilight', -36],
    ['dawn', 14],
  ] as const)('glows only toward the sun in %s', (key, sun) => {
    const toward = skyColor(key, sun, 2);
    const away = skyColor(key, sun + 180, 2);
    expect(luminance(toward)).toBeGreaterThan(luminance(away) * 5);
    expect(toward[0]).toBeGreaterThan(toward[2]);
    expect(away[2]).toBeGreaterThan(away[0]);
    // 高くなるほど暗く、青くなる
    const high = skyColor(key, sun, 40);
    expect(luminance(high)).toBeLessThan(luminance(toward) / 3);
    expect(high[2]).toBeGreaterThan(high[0]);
  });

  it.each(KEYS)('舞台ができるまで見せる %s の空が、舞台の空と同じ色に見える', (key) => {
    // 既定の視点で、画面の上端・中ほど・水平線に当たる仰角（度）
    [29.4, 11.7, 0].forEach((elevation, i) => {
      const hex = SKIES[key].bg[i]!;
      skyColor(key, 0, elevation).forEach((light, c) => {
        const shown = parseInt(hex.slice(1 + c * 2, 3 + c * 2), 16);
        expect(Math.abs(shown - screenValue(light) * 255)).toBeLessThan(9);
      });
    });
  });

  it.each(KEYS)('leaves a visible horizon over the open sea in %s', (key) => {
    // 海は、水平線の近くで数度上の空を映す。低い空がそれより明るいと、空と海の境が見える
    const [low, above] = [skyColor(key, 180, 0), skyColor(key, 180, 4)].map(luminance);
    expect(low).toBeGreaterThan(above! * 1.1);
  });

  it.each(KEYS)('stays well below the light of the drones (1.0) in %s', (key) => {
    for (let az = -180; az < 180; az += 10) {
      for (let el = 0; el <= 90; el += 2)
        expect(Math.max(...skyColor(key, az, el))).toBeLessThan(0.35);
    }
  });

  it.each(KEYS)('has no seam behind the viewer in %s', (key) => {
    for (const el of [0, 3, 20, 60]) {
      const [a, b] = [skyColor(key, -180, el), skyColor(key, 180, el)];
      a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 6));
    }
  });
});

describe('bakeSky', () => {
  it('puts the horizon in the first row and the zenith in the last', () => {
    expect(elevationAt(0)).toBe(0);
    expect(elevationAt(1)).toBeCloseTo(90, 6);
    const table = bakeSky('twilight');
    expect(table).toHaveLength(SKY_W * SKY_H * 4);
    const x = 40;
    const azimuth = ((x + 0.5) / SKY_W - 0.5) * 360;
    skyColor('twilight', azimuth, 0).forEach((v, ch) =>
      expect(table[x * 4 + ch]).toBeCloseTo(v, 5)
    );
    const top = ((SKY_H - 1) * SKY_W + x) * 4;
    skyColor('twilight', azimuth, 90).forEach((v, ch) => expect(table[top + ch]).toBeCloseTo(v, 5));
  });
});

describe('wrapDegrees', () => {
  it('folds any angle into -180..180', () => {
    expect(wrapDegrees(190)).toBe(-170);
    expect(wrapDegrees(-190)).toBe(170);
    expect(wrapDegrees(725)).toBe(5);
  });
});
