import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { bakeFacades, panelAverages } from './facade';
import { type Box, PANELS, polar } from './layout';
import { skylineBands } from './roofline';

const box = (azimuth: number, more: Partial<Box> = {}): Box => ({
  ...polar(azimuth, 1300),
  y: 0,
  w: 60,
  d: 60,
  h: 40,
  yaw: 0,
  panel: PANELS.home,
  glow: 1,
  wall: 1,
  emit: [0, 0, 0],
  route: 0,
  ...more,
});
const panels = [0, 1, 2, 3].map((i) => [i, i, i] as const);

describe('skylineBands', () => {
  it('takes the height and the light of the buildings in each direction', () => {
    const bands = skylineBands({ boxes: [box(21)] }, panels);
    const middle = bands.find((b) => Math.abs((Math.atan2(b.x, -b.z) * 180) / Math.PI - 21) < 0.1)!;
    expect(middle.height).toBeCloseTo(40, 0);
    expect(middle.color[0]).toBeCloseTo(PANELS.home, 3);
    expect(middle.width).toBeCloseTo((1300 * 2 * Math.PI) / 180, 0);
  });

  it('ignores ships and the bridge', () => {
    expect(
      skylineBands({ boxes: [box(150, { route: 1 }), box(-50, { panel: null })] }, panels)
    ).toEqual([]);
  });

  it('covers the whole city with a light much dimmer than the drones', () => {
    const bands = skylineBands(makeCity(), panelAverages(bakeFacades()));
    expect(bands.length).toBeGreaterThan(60);
    expect(bands.length).toBeLessThan(100);
    for (const b of bands) {
      expect(b.height).toBeLessThan(200);
      expect(Math.max(...b.color)).toBeLessThan(0.15);
    }
  });
});
