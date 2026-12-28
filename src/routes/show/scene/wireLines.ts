import { type Box, type City, type Coast, GROUND, polar } from './layout';

/** 線（2 点ずつ）と、線を隠す面（3 点ずつ）の座標（m） */
export interface WireShape {
  /** 見分ける目印になる線（橋・高い建物） */
  strong: Float32Array;
  /** ほかの建物・岸・山の線 */
  weak: Float32Array;
  faces: Float32Array;
}

/** これより高い建物を、目印として明るい線で描く（m。見た目） */
const TALL = 90;

/** 夜景と同じ街・橋・岸・山を、線にする。動く船は描かない */
export function wireLines(
  city: Pick<City, 'boxes' | 'ridges'>,
  coast: readonly Coast[]
): WireShape {
  const strong: number[] = [];
  const weak: number[] = [];
  const faces: number[] = [];
  type P = readonly [number, number, number];
  const quad = (a: P, b: P, c: P, d: P) => faces.push(...a, ...b, ...c, ...a, ...c, ...d);

  const addBox = (b: Box) => {
    const [cos, sin] = [Math.cos(b.yaw), Math.sin(b.yaw)];
    const at = (sx: number, sz: number, y: number): P => {
      const [x, z] = [(sx * b.w) / 2, (sz * b.d) / 2];
      return [b.x + x * cos + z * sin, y, b.z - x * sin + z * cos];
    };
    const ring = (y: number) => [at(-1, 1, y), at(1, 1, y), at(1, -1, y), at(-1, -1, y)] as const;
    const [low, top] = [ring(b.y), ring(b.y + b.h)];
    const lines = b.panel === null || b.y + b.h > TALL ? strong : weak;
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      lines.push(...top[i]!, ...top[j]!, ...low[i]!, ...top[i]!);
      // 地面に立つ物の下の縁は描かない（建物の足元に線が重なって、つぶれて見えるため）
      if (b.floating) lines.push(...low[i]!, ...low[j]!);
      quad(low[i]!, low[j]!, top[j]!, top[i]!);
    }
    quad(top[0], top[1], top[2], top[3]);
  };
  for (const b of city.boxes) if (b.route === 0) addBox(b);

  for (const r of city.ridges) {
    for (let i = 1; i < r.points.length; i++) {
      const [p, q] = [r.points[i - 1]!, r.points[i]!];
      const [a, b] = [polar(p[0], r.radius), polar(q[0], r.radius)];
      weak.push(a.x, p[1], a.z, b.x, q[1], b.z);
      quad([a.x, 0, a.z], [b.x, 0, b.z], [b.x, q[1], b.z], [a.x, p[1], a.z]);
    }
  }
  for (let i = 1; i < coast.length; i++) {
    const [p, q] = [coast[i - 1]!, coast[i]!];
    const [a, b] = [polar(p.azimuth, p.near), polar(q.azimuth, q.near)];
    weak.push(a.x, GROUND, a.z, b.x, GROUND, b.z);
  }
  return {
    strong: new Float32Array(strong),
    weak: new Float32Array(weak),
    faces: new Float32Array(faces),
  };
}

/** 海面の升目（m）。編隊の大きさを読む物差しになる */
export const GRID_STEP = 50;
const GRID_REACH = 1000;

export function gridLines(): Float32Array {
  const list: number[] = [];
  for (let v = -GRID_REACH; v <= GRID_REACH; v += GRID_STEP) {
    list.push(v, 0, -GRID_REACH, v, 0, GRID_REACH, -GRID_REACH, 0, v, GRID_REACH, 0, v);
  }
  return new Float32Array(list);
}

export interface Extent {
  low: [number, number, number];
  high: [number, number, number];
}

/** 編隊を囲む範囲 */
export function extentOf(positions: ArrayLike<number>): Extent {
  const low: Extent['low'] = [Infinity, Infinity, Infinity];
  const high: Extent['high'] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    low[k] = Math.min(low[k]!, positions[i]!);
    high[k] = Math.max(high[k]!, positions[i]!);
  }
  return { low, high };
}

/** 編隊の範囲の枠：海面の四角・いちばん低い機体と高い機体の高さの四角・四隅の柱。線の数はいつも同じ */
export function frameLines({ low, high }: Extent): number[] {
  const list: number[] = [];
  const corners = [
    [low[0], low[2]],
    [high[0], low[2]],
    [high[0], high[2]],
    [low[0], high[2]],
  ] as const;
  for (let i = 0; i < 4; i++) {
    const [x, z] = corners[i]!;
    const [u, w] = corners[(i + 1) % 4]!;
    for (const y of [0, low[1], high[1]]) list.push(x, y, z, u, y, w);
    list.push(x, 0, z, x, high[1], z);
  }
  return list;
}
