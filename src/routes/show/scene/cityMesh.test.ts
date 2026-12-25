import { describe, expect, it } from 'vitest';
import { makeCity } from './city';
import { buildMesh } from './cityMesh';
import { PANEL_COLUMNS } from './facade';
import { type Box, coastline, GROUND, PANELS, SEAT } from './layout';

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

  it('leaves out the walls whose front cannot be seen from anywhere in the bay', () => {
    /** 作った壁の外向き（x, z）。1 枚が 4 点で、最後の 1 枚は屋上 */
    const walls = (b: Box) => {
      const { position } = buildMesh({ ridges: [], boxes: [b] });
      return Array.from({ length: position.length / 12 - 1 }, (_, i) => {
        const [x0, , z0, x1, , z1] = position.slice(i * 12);
        const length = Math.hypot(x1! - x0!, z1! - z0!);
        return { nx: (z0! - z1!) / length, nz: (x1! - x0!) / length, x: x0!, z: z0! };
      });
    };
    /** カメラの届く範囲の縁を一回りして、壁の表が見える所があるか */
    const seen = (w: ReturnType<typeof walls>[number]) =>
      Array.from({ length: 360 }, (_, deg) => (deg * Math.PI) / 180).some(
        (a) => w.nx * (Math.sin(a) * SEAT.reach - w.x) + w.nz * (Math.cos(a) * SEAT.reach - w.z) > 0
      );
    for (const yaw of [0, 0.42, -0.3, 1.2]) {
      const far = walls(box(-1400, { yaw }));
      expect(far).toHaveLength(3);
      expect(far.every(seen)).toBe(true);
    }
    // 近い物と動く船は、裏へ回り込めるので全部の壁を持つ
    expect(walls(box(-500))).toHaveLength(4);
    expect(walls(box(-1400, { route: 1 }))).toHaveLength(4);
  });

  it('lays the land before everything else, facing up, from the water to the far end', () => {
    const coast = coastline();
    const bare = buildMesh({ ridges: [], boxes: [box(-1300)] });
    const { position, facade, index } = buildMesh({ ridges: [], boxes: [box(-1300)] }, coast);
    const points = position.length / 3 - bare.position.length / 3;
    const at = (i: number) =>
      [0, 1, 2].map((ch) => position[i * 3 + ch]!) as [number, number, number];
    for (let i = 0; i < points; i++) {
      const [x, y, z] = at(i);
      const { near, far } = coast[i % coast.length]!;
      const row = Math.floor(i / coast.length);
      expect(facade[i * 4 + 3]).toBeLessThan(0);
      expect(y).toBe(row === 0 ? 0 : GROUND);
      expect(Math.hypot(x, z)).toBeGreaterThan(near - 1);
      expect(Math.hypot(x, z)).toBeLessThan(far + 1);
    }
    // 建物の三角形は、陸の後ろに同じ数だけ並ぶ
    const own = index.length - bare.index.length;
    expect(Math.max(...index.slice(0, own))).toBe(points - 1);
    expect(Math.min(...index.slice(own))).toBe(points);
    for (let t = 0; t < own; t += 3) {
      const [a, b, c] = [at(index[t]!), at(index[t + 1]!), at(index[t + 2]!)];
      const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
      // 岸壁の面は真横を向くので 0。地面は上を向く
      expect(up).toBeGreaterThan(a[1] === 0 || c[1] === 0 ? -1 : 0);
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

  it('knows which upright edges of a wall are the outline of the building', () => {
    const { position, edge } = buildMesh({ ridges: [], boxes: [box(-1300)] });
    /** 正面の壁（z がいちばん手前の 4 点）の左右の縁が、目の位置 x から見て輪郭になるか */
    const outline = (eyeX: number, eyeZ: number) => {
      const found = { left: false, right: false };
      for (let i = 0; i < 4; i++) {
        const [x, z] = [position[i * 3]!, position[i * 3 + 2]!];
        const [nx, nz, side] = [edge[i * 4]!, edge[i * 4 + 1]!, edge[i * 4 + 2]!];
        expect(side).toBe(Math.sign(x));
        if (nx * (eyeX - x) + nz * (eyeZ - z) < 0) found[side < 0 ? 'left' : 'right'] = true;
      }
      return found;
    };
    expect(outline(0, 320)).toEqual({ left: true, right: true });
    // 右へ回り込むと右の壁が見えて、角は輪郭でなくなる
    expect(outline(900, 0)).toEqual({ left: true, right: false });
  });

  it('tells the edges against the sky or the water from the ones against the ground', () => {
    const kinds = (boxes: Box[], y: number) => {
      const { position, edge } = buildMesh({ ridges: [], boxes });
      // 最後の 4 点は屋上の面
      const walls = position.length / 3 - 4;
      return Array.from({ length: walls }, (_, i) => i)
        .filter((i) => position[i * 3 + 1] === y)
        .map((i) => edge[i * 4 + 3]);
    };
    const [ground, deck] = [box(-1300), box(-1300, { y: 40, h: 5, floating: true })];
    expect(new Set(kinds([ground], 60))).toEqual(new Set([1]));
    expect(new Set(kinds([ground], 0))).toEqual(new Set([0]));
    expect(new Set(kinds([deck], 40))).toEqual(new Set([-1]));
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
