import {
  addLight,
  type Box,
  type City,
  DARK,
  dimmed,
  GROUND,
  LAMP,
  mix,
  polar,
  SHORE,
  shoreRadius,
  smooth,
} from './layout';

/** 湾の施設：つり橋・船・灯浮標と、湾の反対側の遠い灯 */

/** つり橋の寸法（m）。桁の高さ・塔の高さ・中央から塔まで・塔からケーブルの端まで・桁の幅の半分 */
export const BRIDGE = { deck: 40, tower: 118, half: 290, side: 170, wing: 15 } as const;
/** 橋から街へ下りる高架の道。進む方位（度）・区切りの数・街側の高さ（m）・岸からの奥行き（m、建物の列の間） */
export const RAMP = { turn: 15, parts: 24, low: 12, inland: 82 } as const;

/** 窓の無い箱の、寸法のほかの値。light は照らされた壁の明るさ */
const plain = (light: number, more: Partial<Pick<Box, 'fade' | 'floating' | 'wall'>> = {}) => ({
  panel: null,
  glow: 0,
  wall: 1,
  emit: [light, light * 1.05, light * 1.1] as const,
  route: 0,
  ...more,
});

/** 主ケーブルの高さ。along は橋の中央からの距離（m）。中央の径間は放物線、外の径間は端の桁へ下ろす */
export function cableHeight(along: number): number {
  const a = Math.abs(along);
  const { deck, tower, half, side } = BRIDGE;
  if (a <= half) return deck + 5 + (tower - deck - 5) * (a / half) ** 2;
  const t = Math.min(1, (a - half) / side);
  // 外の径間も自重で少したるむ（中央で 9m）
  return mix(tower, deck, t) - 9 * 4 * t * (1 - t);
}

/** 桁の端が、両岸の塊の上へ載る長さ（m） */
const LANDING = 36;

/** 取り付け道路：橋の端から、岸の建物の裏を通って街へ下りる高架と、その街灯 */
function addRamp(city: City, start: { x: number; z: number }): void {
  const { turn, parts, low, inland } = RAMP;
  const from = (Math.atan2(start.x, -start.z) * 180) / Math.PI;
  const near = Math.hypot(start.x, start.z);
  const road = Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    const az = from + turn * t;
    const radius = mix(near, shoreRadius(az) + inland, smooth(0, 0.5, t));
    const foot = radius > shoreRadius(az) ? GROUND : 0;
    return { ...polar(az, radius), y: mix(BRIDGE.deck, low, smooth(0.05, 1, t)), foot };
  });
  for (let i = 1; i < road.length; i++) {
    const [p, q] = [road[i - 1]!, road[i]!];
    const [dx, dz] = [q.x - p.x, q.z - p.z];
    const long = Math.hypot(dx, dz);
    const yaw = Math.atan2(-dz, dx);
    const y = (p.y + q.y) / 2 - 3;
    // 継ぎ目に隙間が出ないよう、1m ずつ重ねる
    const deck = { x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, yaw, y, w: long + 1, d: 15, h: 3 };
    city.boxes.push({ ...deck, ...plain(0.016, { floating: true }) });
    if (i % 2 === 0) continue;
    city.boxes.push({ ...deck, y: p.foot, w: 2.5, d: 4, h: y - p.foot, ...plain(0.016) });
    for (const side of [-6.5, 6.5]) {
      const lamp = { x: p.x - (dz / long) * side, z: p.z + (dx / long) * side };
      addLight(city, lamp, p.y + 6, dimmed(LAMP.soft, 0.78), 2.5, { streak: 0.1 });
    }
  }
}

export function addBridge(city: City, rand: () => number): void {
  const { deck, tower, half, side, wing } = BRIDGE;
  // 水路の手前の角から、向かいの岸の奥へ渡す。観客席から斜めに見えて、塔の 2 本の柱が重ならない
  const right = SHORE.cityLeft + 0.4;
  const a = polar(right, shoreRadius(right) + 14);
  const b = polar(SHORE.strait + 1, 2000);
  const span = Math.hypot(b.x - a.x, b.z - a.z);
  const [ux, uz] = [(b.x - a.x) / span, (b.z - a.z) / span];
  /** 橋の中央から、橋に沿った距離と横へのずれの場所 */
  const at = (along: number, across: number) => ({
    x: (a.x + b.x) / 2 + ux * along - uz * across,
    z: (a.z + b.z) / 2 + uz * along + ux * across,
  });
  const yaw = Math.atan2(-uz, ux);
  const part = (
    along: number,
    across: number,
    y: number,
    w: number,
    d: number,
    h: number,
    ...look: Parameters<typeof plain>
  ) => void city.boxes.push({ ...at(along, across), yaw, y, w, d, h, ...plain(...look) });
  // 桁は両端の塊の上まで延ばす
  part(0, 0, deck - 4, span + 2 * LANDING, wing * 2, 4, 0.016, { floating: true });
  for (const s of [-half, half]) {
    // 塔：柱 2 本と横梁 3 本。桁の上からの照明で、桁のすぐ上がいちばん明るく、上ほど暗い
    for (const c of [-wing, wing]) {
      part(s, c, 0, 7.5, 6, deck - 2, 0.035);
      part(s, c, deck - 2, 7.5, 6, tower + 2 - deck, 0.14, { fade: 0.4 });
    }
    for (const [y, light] of [
      [deck - 9, 0.04],
      [(deck + tower) / 2 + 2, 0.085],
      [tower - 7, 0.055],
    ] as const) {
      part(s, 0, y, 6, wing * 2, 7, light, { floating: true });
    }
    for (const c of [-wing, wing]) {
      addLight(city, at(s, c), tower + 2, dimmed(LAMP.red, 0.9), 3.2, {
        blink: 0.35,
        streak: 0.08,
      });
      addLight(city, at(s, c), tower * 0.62, dimmed(LAMP.red, 0.55), 3.2, { streak: 0.05 });
    }
  }
  for (const s of [-1, 1]) {
    // アンカレイジ：主ケーブルを留めるコンクリートの塊。桁を下から受けて、橋を岸に着ける
    part(s * (span / 2 + 18), 0, 0, 38, wing * 2 + 8, 25, 0.024, { fade: 0.6 });
    part(s * (span / 2 + 14), 0, 25, 26, wing * 2, deck - 29, 0.016);
  }
  addRamp(city, at(-span / 2 - LANDING, 0));
  for (const c of [-wing, wing]) {
    // ケーブルの灯と、桁の街灯
    for (let s = 6 - half - side; s <= half + side - 6; s += 10.5) {
      addLight(city, at(s, c), cableHeight(s), dimmed(LAMP.cool, 0.42), 2.2, { streak: 0.1 });
    }
    for (let s = -17 - span / 2; s < span / 2; s += 25) {
      addLight(city, at(s, c), deck + 6, dimmed(LAMP.soft, 0.78), 2.7, {
        streak: 0.06 + 0.2 * rand(),
      });
    }
  }
}

/**
 * 船の航路と大きさ（見た目）。基点の方位と距離・進む向き・速さ（m/s）・行き来する長さ（m）と、
 * 船の長さ・幅・船体の高さ・上部の高さ（m）。沖を横切る 3 隻と、街の前を通る小さな 1 隻
 */
export const ROUTES = [
  { az: 135, radius: 1250, heading: 200, speed: 3.6, length: 2200, size: [44, 10, 5, 6] },
  { az: -148, radius: 1650, heading: 62, speed: 4.4, length: 3600, size: [110, 18, 8, 13] },
  { az: 163, radius: 2500, heading: 96, speed: 5, length: 5200, size: [170, 26, 11, 20] },
  { az: 10, radius: 760, heading: 90, speed: 2.4, length: 1300, size: [30, 8, 3.5, 5] },
] as const;

export function addShips(city: City): void {
  for (const [i, ship] of ROUTES.entries()) {
    const [length, beam, hull, house] = ship.size;
    const route = i + 1;
    const center = polar(ship.az, ship.radius);
    const forward = polar(ship.heading, 1);
    const at = (along: number, across: number) => ({
      x: center.x + forward.x * along - forward.z * across,
      z: center.z + forward.z * along + forward.x * across,
    });
    const part = {
      yaw: Math.atan2(-forward.z, forward.x),
      panel: null,
      glow: 0,
      emit: DARK,
      route,
    };
    // 1 隻目は長い客室の遊覧船、ほかは船尾に上部のある船
    const cruise = i === 0;
    const aft = cruise ? 0 : -length * 0.36;
    const cabin = length * (cruise ? 0.62 : 0.18);
    city.boxes.push({ ...part, ...at(0, 0), y: 0, w: length, d: beam, h: hull, wall: 0.6 });
    city.boxes.push({
      ...part,
      ...at(aft, 0),
      y: hull,
      w: cabin,
      d: beam * 0.8,
      h: house,
      wall: 0.9,
    });
    // 航海灯：前後の白い灯と、右舷の緑・左舷の赤
    const mast = hull + house + 5;
    const white = dimmed(LAMP.cool, 0.95);
    addLight(city, at(length * 0.3, 0), mast * 0.86, white, 2.6, { route, streak: 0.35 });
    addLight(city, at(-length * 0.34, 0), mast * 1.15, white, 2.6, { route, streak: 0.35 });
    addLight(city, at(length * 0.22, beam / 2), hull + 2, dimmed(LAMP.green, 0.75), 2.2, {
      route,
      streak: 0.12,
    });
    addLight(city, at(length * 0.22, -beam / 2), hull + 2, dimmed(LAMP.red, 0.8), 2.2, {
      route,
      streak: 0.12,
    });
    // 船室の灯の列
    const cabinLight = dimmed(cruise ? LAMP.warm : LAMP.soft, 0.42);
    for (let s = aft - cabin * 0.47; s <= aft + cabin * 0.47; s += cruise ? 3.2 : 4.5) {
      for (const c of [-0.41, 0.41]) {
        addLight(city, at(s, c * beam), hull + house * 0.55, cabinLight, 1.8, {
          route,
          streak: cruise ? 0.06 : 0,
        });
      }
    }
  }
}

/** 灯浮標。航路の目印で、赤と緑が明滅する */
const BUOYS = [
  { az: 78, radius: 620, color: LAMP.red },
  { az: 104, radius: 760, color: LAMP.green },
  { az: -118, radius: 700, color: LAMP.green },
  { az: -96, radius: 880, color: LAMP.red },
  { az: 174, radius: 900, color: LAMP.red },
] as const;

/** 湾の反対側の低い岸。左右の端（度）と灯の数。水平線の上に、切れ切れの細い灯の列だけが見える */
const FAR_COASTS = [
  [98, 141, 90],
  [-139, -108, 60],
] as const;

/** 沖の漁船が海を照らす灯。方位（度）と距離（m）。街の無い側へ回っても、水平線の場所が分かるようにする */
const FISHING = [
  [144, 7300],
  [151, 6100],
  [153.5, 6600],
  [165, 7900],
  [178, 6400],
  [185, 7600],
  [187.5, 7200],
  [199, 6000],
  [209, 7500],
  [216, 6700],
] as const;

export function addFarLights(city: City, rand: () => number): void {
  for (const [az, radius] of FISHING) {
    addLight(city, polar(az, radius), 9, dimmed(LAMP.cool, 0.85), 7, { streak: 0.3 });
  }
  BUOYS.forEach((b, i) => {
    addLight(city, polar(b.az, b.radius), 5, dimmed(b.color, 0.9), 1.9, {
      blink: (i + 1) / BUOYS.length,
      streak: 0.12,
    });
  });
  for (const [from, to, count] of FAR_COASTS) {
    for (let i = 0; i < count; i++) {
      const t = rand();
      // 両端ほど暗くして、岸が水平線に消えていくように見せる
      const light = (0.16 + 0.26 * rand()) * Math.sin(t * Math.PI);
      const at = polar(mix(from, to, t), 9000 + 2500 * rand());
      addLight(city, at, 10 + 35 * rand(), dimmed(rand() < 0.6 ? LAMP.soft : LAMP.warm, light), 9);
    }
  }
}
