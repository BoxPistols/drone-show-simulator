import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { buildMesh } from './cityMesh';
import { PANEL_COLUMNS } from './facade';
import { type Box, PANELS } from './layout';

const box = (z: number, more: Partial<Box> = {}): Box => ({
  x: 0,
  z,
  y: 0,
  w: 30,
  d: 20,
  h: 60,
  yaw: 0,
  panel: PANELS.home,
  glow: 1,
  wall: 1,
  emit: [0, 0, 0],
  route: 0,
  ...more,
});

describe('buildMesh', () => {
  it('draws far things first, so that near ones cover them', () => {
    const { position } = buildMesh({ ridges: [], boxes: [box(-1300), box(-2000), box(-1600)] });
    const each = position.length / 3;
    const depth = [0, 1, 2].map((i) => -position[i * each + 2]!);
    expect(depth[0]).toBeGreaterThan(depth[1]!);
    expect(depth[1]).toBeGreaterThan(depth[2]!);
  });

  it('draws ships after the city', () => {
    const { route } = buildMesh({ ridges: [], boxes: [box(900, { route: 2 }), box(-1300)] });
    expect(route[0]).toBe(0);
    expect(route.at(-1)).toBe(2);
  });

  it('turns every wall outward', () => {
    const { position, index } = buildMesh({ ridges: [], boxes: [box(-1300, { yaw: 0.4 })] });
    const p = (i: number) =>
      [0, 1, 2].map((ch) => position[index[i]! * 3 + ch]!) as [number, number, number];
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [p(t), p(t + 1), p(t + 2)];
      const u = b.map((v, i) => v - a[i]!) as [number, number, number];
      const v = c.map((w, i) => w - a[i]!) as [number, number, number];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const out = [a[0], a[1] - 30, a[2] + 1300];
      expect(n[0]! * out[0]! + n[1]! * out[1]! + n[2]! * out[2]!).toBeGreaterThan(0);
    }
  });

  it('fades the light of a wall toward its top', () => {
    const lit = box(-1300, { emit: [0.1, 0.1, 0.1], fade: 0.4 });
    const { position, tone } = buildMesh({ ridges: [], boxes: [lit] });
    for (let i = 0; i < position.length / 3; i++) {
      // 向きごとの明るさ（SIDE_SHADE）は、空の光を返す割合（最後の値）にも同じだけ掛かっている
      const own = tone[i * 4]! / tone[i * 4 + 3]!;
      expect(own).toBeCloseTo(position[i * 3 + 1]! > 1 ? 0.04 : 0.1, 5);
    }
  });

  it('keeps the windows of a wall inside one kind of panel', () => {
    const { facade } = buildMesh(makeCity());
    for (let i = 0; i < facade.length; i += 16) {
      const u = [0, 4, 8, 12].map((k) => facade[i + k]! * 4);
      const [from, to] = [Math.min(...u), Math.max(...u)];
      expect(to - from).toBeLessThanOrEqual(1);
      expect(Math.ceil(to - 1e-6) - Math.floor(from + 1e-6)).toBeLessThanOrEqual(1);
      expect((to - from) * PANEL_COLUMNS).toBeLessThanOrEqual(PANEL_COLUMNS);
    }
  });
});
