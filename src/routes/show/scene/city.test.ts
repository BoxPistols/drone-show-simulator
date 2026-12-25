import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { BRIDGE, cableHeight, ROUTES } from './harbor';
import { polar, shoreRadius } from './layout';

const city = makeCity();
const azimuth = (p: { x: number; z: number }) => (Math.atan2(p.x, -p.z) * 180) / Math.PI;
const radius = (p: { x: number; z: number }) => Math.hypot(p.x, p.z);
const buildings = city.boxes.filter((b) => b.panel !== null);

describe('makeCity', () => {
  it('is the same city every time', () => {
    expect(makeCity()).toEqual(city);
  });

  it('stays on the far shore, clear of any camera around the formation', () => {
    for (const b of buildings) {
      expect(radius(b)).toBeGreaterThan(1150);
      expect(Math.abs(azimuth(b))).toBeLessThan(95);
    }
    // 街の正面 60 度ずつは 1.2〜2.2km
    const front = buildings.filter((b) => azimuth(b) > -40 && azimuth(b) < 58);
    expect(front.length).toBeGreaterThan(250);
    for (const b of front) expect(radius(b)).toBeLessThan(2250);
  });

  it('builds on land, not in the water', () => {
    for (const b of buildings) expect(radius(b)).toBeGreaterThan(shoreRadius(azimuth(b)));
  });

  it('has a skyline with towers and gaps', () => {
    const top = (from: number, to: number) =>
      Math.max(
        ...buildings.filter((b) => azimuth(b) >= from && azimuth(b) < to).map((b) => b.y + b.h)
      );
    expect(top(-20, -10)).toBeGreaterThan(120);
    expect(top(13, 23)).toBeGreaterThan(80);
    expect(top(26, 30)).toBeLessThan(60);
  });

  it('puts red lights on tall buildings', () => {
    const red = city.lights.filter(
      (l) => l.blink > 0 && l.route === 0 && l.color[0] > l.color[1] * 5
    );
    for (const b of buildings.filter((t) => t.y + t.h > 75)) {
      // 上の階を細くした建物は、上の箱に付く
      const roof = red.filter((l) => Math.hypot(l.x - b.x, l.z - b.z) < 30 && l.y > b.y + b.h);
      expect(roof.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('rests both ends of the bridge on solid blocks', () => {
    const deck = city.boxes.reduce((a, b) => (b.w > a.w ? b : a));
    for (const half of [-deck.w / 2, deck.w / 2]) {
      const x = deck.x + Math.cos(deck.yaw) * half;
      const z = deck.z - Math.sin(deck.yaw) * half;
      const blocks = city.boxes.filter(
        (b) => b !== deck && b.panel === null && Math.hypot(b.x - x, b.z - z) < 30
      );
      // 地面から桁の上まで積み上がっている
      expect(Math.min(...blocks.map((b) => b.y))).toBe(0);
      expect(Math.max(...blocks.map((b) => b.y + b.h))).toBeGreaterThan(deck.y + deck.h);
    }
  });

  it('keeps the lights dimmer than the drones', () => {
    for (const l of city.lights) expect(Math.max(...l.color)).toBeLessThan(1);
  });
});

describe('cableHeight', () => {
  it('hangs from the towers and stays above the deck', () => {
    expect(cableHeight(BRIDGE.half)).toBeCloseTo(BRIDGE.tower, 6);
    expect(cableHeight(-BRIDGE.half)).toBeCloseTo(BRIDGE.tower, 6);
    expect(cableHeight(0)).toBeGreaterThan(BRIDGE.deck);
    for (let s = 5; s <= BRIDGE.half; s += 5)
      expect(cableHeight(s)).toBeGreaterThan(cableHeight(s - 5));
    expect(cableHeight(BRIDGE.half + BRIDGE.side)).toBeCloseTo(BRIDGE.deck, 6);
  });
});

describe('ROUTES', () => {
  it.each(ROUTES.map((r, i) => [i + 1, r] as const))(
    'keeps ship %i afloat and away from the show',
    (_, r) => {
      const base = polar(r.az, r.radius);
      const forward = polar(r.heading, 1);
      for (let s = -0.5; s <= 0.5; s += 0.02) {
        const p = { x: base.x + forward.x * s * r.length, z: base.z + forward.z * s * r.length };
        expect(radius(p)).toBeGreaterThan(420);
        expect(radius(p)).toBeLessThan(shoreRadius(azimuth(p)) - 60);
      }
    }
  );
});
