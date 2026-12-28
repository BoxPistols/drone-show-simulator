import { prng } from '~/lib/prng';
import { COLUMN_M, FLOOR_M, PANEL_COLUMNS, PANEL_FLOORS } from './facade';
import { GROUND_M } from './groundLights';
import { type Box, type City, type Coast, dimmed, GROUND, polar, type Ridge, SEAT } from './layout';
import type { Rgb } from './sky';

/**
 * 陸・街・橋・船・山の形を、1 回の描画で済む頂点の並びにまとめる。
 *
 * 奥行きの比較（深度）は使わず、原点から遠い順に並べて上から塗る。街は原点から 1200m 以遠にあり、カメラはその
 * 内側にいるので、同じ視線の上では必ず「原点に近い物 = カメラにも近い物」になり、どの向きから見ても順番が正しい。
 * カメラの near / far の設定にも左右されない
 */
interface MeshArrays {
  position: Float32Array;
  /** 窓の画像の横・縦、窓明かりの強さ、海面からの高さ m。陸の面では、通りの灯の画像の横・縦、街の灯の割合、LAND */
  facade: Float32Array;
  /** 面が出す光（線形 RGB）と、面が空の光を返す割合 */
  tone: Float32Array;
  /** 船の航路の番号 */
  route: Float32Array;
  /** 輪郭になり得る縁の印。隣の壁の向き（x, z）、角の左右（左 -1・右 1・無し 0）、上下の縁の種類（EDGE） */
  edge: Float32Array;
  index: Uint32Array;
  /** index の先頭から陸の面が続く数 */
  land: number;
}

/** 上下の縁の種類。roof = 低い視点のときだけ輪郭になる屋上、top = いつも輪郭になる上端、base = 宙に浮いた下端 */
const EDGE = { none: 0, roof: 1, top: 2, base: -1 } as const;
type Corner = readonly [facingX: number, facingZ: number, side: number, kind: number];
const NO_EDGE: Corner = [0, 0, 0, EDGE.none];

/** 面の向きごとの明るさ。観客席を向く面を基準に、側面と屋上を暗くして箱の角を見せる（見た目） */
const SIDE_SHADE = [1, 0.62, 0.8, 0.5] as const;
const ROOF_SHADE = 0.42;

/** 陸の面の印。高さの代わりに入れる */
export const LAND = -1;
/** 奥へ向かう陸の分割数。間隔は遠いほど広い */
const LAND_ROWS = 6;
/** 街の地面が返す光（線形 RGB）。人家の無い岬は、林なのでこの半分（見た目） */
const SOIL: Rgb = [0.0035, 0.0036, 0.0042];
/** 地面が空の光を返す割合（見た目） */
const SOIL_WALL = 0.08;

/** coast = 陸の縁（layout.ts の coastline）。省くと陸の面を作らない */
export function buildMesh(
  city: Pick<City, 'boxes' | 'ridges'>,
  coast: readonly Coast[] = []
): MeshArrays {
  const position: number[] = [];
  const facade: number[] = [];
  const tone: number[] = [];
  const route: number[] = [];
  const edge: number[] = [];
  const index: number[] = [];
  const rand = prng(77);

  /** 四角形 1 枚。角は下の 2 つ、上の 2 つの順 */
  const quad = (
    corners: readonly (readonly [x: number, y: number, z: number, u: number, v: number])[],
    b: Pick<Box, 'glow' | 'emit' | 'fade' | 'wall' | 'route'>,
    shade: number,
    edges: readonly Corner[]
  ) => {
    const base = position.length / 3;
    for (const [i, [x, y, z, u, v]] of corners.entries()) {
      const lit = i < 2 ? shade : shade * (b.fade ?? 1);
      position.push(x, y, z);
      facade.push(u, v, b.glow, y);
      tone.push(b.emit[0] * lit, b.emit[1] * lit, b.emit[2] * lit, b.wall * shade);
      route.push(b.route);
      edge.push(...edges[i]!);
    }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  /** 岸から奥へ続く地面。何よりも先に塗り、建物と山がその上に載る */
  const addLand = () => {
    for (let row = 0; row < LAND_ROWS + 2; row++) {
      for (const { azimuth, near, far, town } of coast) {
        // 0 行目は水際、1 行目はその真上の岸壁の縁、その先は奥の端まで
        const { x, z } = polar(azimuth, near * (far / near) ** (Math.max(0, row - 1) / LAND_ROWS));
        position.push(x, row === 0 ? 0 : GROUND, z);
        facade.push(x / GROUND_M, z / GROUND_M, row === 0 ? 0 : town, LAND);
        tone.push(...dimmed(SOIL, 0.5 + 0.5 * town), SOIL_WALL);
        route.push(0);
        edge.push(0, 0, 0, row === 0 ? EDGE.base : EDGE.none);
        if (row === 0 || azimuth === coast[0]!.azimuth) continue;
        const b = position.length / 3 - 1;
        const a = b - coast.length;
        index.push(a - 1, a, b, a - 1, b, b - 1);
      }
    }
  };

  const addBox = (b: Box) => {
    const cos = Math.cos(b.yaw);
    const sin = Math.sin(b.yaw);
    const corner = (sx: number, sz: number) => {
      const x = (sx * b.w) / 2;
      const z = (sz * b.d) / 2;
      return [b.x + x * cos + z * sin, b.z - x * sin + z * cos] as const;
    };
    // 手前（+z）から反時計回り。原点から見て正面になる面が SIDE_SHADE の先頭に来るよう、街の側の yaw と揃えてある
    const ring = [corner(-1, 1), corner(1, 1), corner(1, -1), corner(-1, -1)];
    /** ring の順の、壁の外向き */
    const out = [
      [sin, cos],
      [cos, -sin],
      [-sin, -cos],
      [-cos, sin],
    ] as const;
    const low = b.floating ? EDGE.base : EDGE.none;
    const floor = Math.floor(rand() * PANEL_FLOORS);
    const top = b.y + b.h;
    for (let i = 0; i < 4; i++) {
      const [left, right] = [out[(i + 3) % 4]!, out[(i + 1) % 4]!];
      const [x0, z0] = ring[i]!;
      const [x1, z1] = ring[(i + 1) % 4]!;
      const columns = Math.max(1, Math.round((i % 2 === 0 ? b.w : b.d) / COLUMN_M));
      // 窓の並びの選び方（乱数）は、描かない壁の分も進める
      const spare = Math.max(0, PANEL_COLUMNS - columns - 1);
      const from = (b.panel ?? 0) * PANEL_COLUMNS + Math.floor(rand() * spare);
      const u0 = from / (PANEL_COLUMNS * 4);
      const u1 = (from + Math.min(columns, PANEL_COLUMNS)) / (PANEL_COLUMNS * 4);
      // 湾の内側のどこから見ても裏になる壁は作らない。面までの距離がカメラの届く範囲より長ければ、表は見えない
      const [nx, nz] = out[i]!;
      if (b.route === 0 && nx * x0 + nz * z0 > SEAT.reach) continue;
      const v0 = floor / PANEL_FLOORS;
      const v1 = (floor + Math.round(b.h / FLOOR_M)) / PANEL_FLOORS;
      quad(
        [
          [x0, b.y, z0, u0, v0],
          [x1, b.y, z1, u1, v0],
          [x1, top, z1, u1, v1],
          [x0, top, z0, u0, v1],
        ],
        b.panel === null ? { ...b, glow: 0 } : b,
        SIDE_SHADE[i]!,
        [
          [...left, -1, low],
          [...right, 1, low],
          [...right, 1, EDGE.roof],
          [...left, -1, EDGE.roof],
        ]
      );
    }
    quad(
      ring.map(([x, z]) => [x, top, z, 0, 0] as const),
      { ...b, glow: 0, emit: dimmed(b.emit, b.fade ?? 1), fade: 1 },
      ROOF_SHADE,
      [NO_EDGE, NO_EDGE, NO_EDGE, NO_EDGE]
    );
  };

  const addRidge = (r: Ridge) => {
    for (let i = 1; i < r.points.length; i++) {
      const [az0, h0] = r.points[i - 1]!;
      const [az1, h1] = r.points[i]!;
      const a = polar(az0, r.radius);
      const b = polar(az1, r.radius);
      quad(
        [
          [a.x, 0, a.z, 0, 0],
          [b.x, 0, b.z, 0, 0],
          [b.x, h1, b.z, 0, 0],
          [a.x, h0, a.z, 0, 0],
        ],
        { glow: 0, emit: [0, 0, 0], wall: r.wall, route: 0 },
        1,
        [NO_EDGE, NO_EDGE, [0, 0, 0, EDGE.top], [0, 0, 0, EDGE.top]]
      );
    }
  };

  const far = (b: { x: number; z: number }) => Math.hypot(b.x, b.z);
  const items = [
    ...city.ridges.map((r) => ({ at: r.radius, draw: () => addRidge(r) })),
    ...city.boxes.map((b) => ({
      // 動く船は、いつも街より手前にいるので最後に回す
      at: b.route > 0 ? -1 : far(b),
      draw: () => addBox(b),
    })),
  ].sort((a, b) => b.at - a.at);
  addLand();
  const land = index.length;
  for (const item of items) item.draw();

  return {
    position: new Float32Array(position),
    facade: new Float32Array(facade),
    tone: new Float32Array(tone),
    route: new Float32Array(route),
    edge: new Float32Array(edge),
    index: new Uint32Array(index),
    land,
  };
}
