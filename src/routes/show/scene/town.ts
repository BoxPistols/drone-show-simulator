import {
  addLight,
  arcDegrees,
  type City,
  DARK,
  dimmed,
  facing,
  LAMP,
  mix,
  type Panel,
  PANELS,
  polar,
  SHORE,
  shoreRadius,
  smooth,
} from './layout';
import type { Rgb } from './sky';

/** 対岸の街：岸に沿って何列かに並べた建物と、その灯・街灯 */

/**
 * 高い建物のまとまり。中心の方位・幅（度）・最も高い建物の高さ（m）。間は低い街並みで、稜線の切れ目になる。
 * 演目の正面（0〜16 度の観客席）から見て編隊の真後ろになる -15〜12 度は低く抑え、窓明かりと編隊の灯が混ざらないようにする
 */
const CLUSTERS = [
  { az: -25, width: 5.5, peak: 168 },
  { az: -9, width: 4, peak: 34 },
  { az: 6, width: 3, peak: 26 },
  { az: 22, width: 5, peak: 124 },
  { az: 35, width: 3, peak: 52 },
  { az: 49, width: 5.5, peak: 98 },
] as const;

/** その方位の、高い建物の高さの目安（m） */
const skylineAt = (azimuth: number) =>
  CLUSTERS.reduce((h, c) => h + c.peak * Math.exp(-(((azimuth - c.az) / c.width) ** 2)), 0);

/** 岸からの奥行き（m）と、その列の高い建物の割合・高さの倍率。手前は低く、奥ほど高い */
const ROWS = [
  { back: 46, tall: 0.1, rise: 0.3 },
  { back: 118, tall: 0.2, rise: 0.55 },
  { back: 205, tall: 0.34, rise: 0.85 },
  { back: 310, tall: 0.44, rise: 1 },
  { back: 440, tall: 0.4, rise: 1 },
  { back: 600, tall: 0.3, rise: 0.92 },
  { back: 790, tall: 0.2, rise: 0.8 },
] as const;

/** 低い街並みだけの岸：左右の端（度）と、岸からの奥行き（m） */
const LOW_ROWS = [
  [SHORE.strait + 1, SHORE.cityLeft + 1, 40],
  [SHORE.strait + 1, SHORE.cityLeft + 1, 170],
  [SHORE.cityRight + 4, SHORE.cityRight + 24, 50],
] as const;

/**
 * 岸に面した、明かりの多い低い建物（店や発着所のつもり）：間隔の下限と幅（度）、岸からの奥行き・横幅の範囲・
 * 高さの範囲（m）。海に伸びる灯のもとが、岸に見えるようにする
 */
const HALLS = { gap: 1.2, spread: 6.5, back: 24, width: [36, 96], height: [8, 13] } as const;

/** 地面の高さ（m）。岸壁の分だけ海面より高い */
const GROUND = 2;
/** これより高い建物に赤い灯を付ける（m）。国内の航空障害灯の基準と同じ 60m */
const BEACON_HEIGHT = 60;
/** これより高い建物に避雷針を立てる（m）。見た目 */
const MAST_HEIGHT = 130;

type Shares<T> = ReadonlyArray<readonly [share: number, value: T]>;

const TOWER_PANELS: Shares<Panel> = [
  [0.5, PANELS.office],
  [0.32, PANELS.corridor],
  [0.18, PANELS.home],
];
const LOW_PANELS: Shares<Panel> = [
  [0.42, PANELS.home],
  [0.2, PANELS.corridor],
  [0.38, PANELS.sparse],
];
const WASH_COLORS: Shares<Rgb> = [
  [0.45, LAMP.soft],
  [0.35, LAMP.cool],
  [0.2, LAMP.warm],
];
const SIGN_COLORS: Shares<Rgb> = [
  [0.5, LAMP.soft],
  [0.22, LAMP.cool],
  [0.18, LAMP.warm],
  [0.05, LAMP.red],
  [0.05, LAMP.green],
];

/** 割合の表（合計 1）から、0〜1 の乱数で 1 つ選ぶ */
function choose<T>(roll: number, table: Shares<T>): T {
  let left = roll;
  for (const [share, value] of table) {
    if (left < share) return value;
    left -= share;
  }
  return table[table.length - 1]![1];
}

/** 高い建物の屋上 */
interface Roof {
  az: number;
  r: number;
  yaw: number;
  w: number;
  d: number;
  /** 屋上の高さ（海面から） */
  y: number;
  wall: number;
}

/** 屋上の機械室と、最も高い建物の避雷針。平らな箱の並びに見えないよう、街の輪郭に段を付ける */
function addRooftops(city: City, roofs: readonly Roof[], rand: () => number): void {
  for (const { az, r, yaw, w, d, y, wall } of roofs) {
    const share = 0.3 + 0.35 * rand();
    const across = (rand() - 0.5) * (1 - share) * 0.8 * w;
    // 原点に近い物ほど後に塗る（cityMesh.ts）ので、1m だけ手前に置いて屋上の面に隠れないようにする
    const at = polar(az, r - 1);
    const h = 4 + 5 * rand();
    const room = {
      x: at.x + Math.cos(yaw) * across,
      z: at.z - Math.sin(yaw) * across,
      yaw,
      panel: null,
      glow: 0,
      wall,
      route: 0,
    };
    // 塔のいくつかは、頂の囲いを照らしている。強さと色は塔ごとに違う
    const lit = y > 60 && rand() < 0.5 ? 0.05 + 0.13 * rand() : 0;
    const emit = dimmed(rand() < 0.6 ? LAMP.cool : LAMP.soft, lit);
    city.boxes.push({ ...room, y, w: w * share, d: d * 0.55, h, emit });
    if (y > MAST_HEIGHT) {
      const mast = 18 + 12 * rand();
      city.boxes.push({ ...room, y: y + h, w: 1.8, d: 1.8, h: mast, emit: DARK });
      addLight(city, room, y + h + mast, dimmed(LAMP.red, 0.85), 2.6, { blink: rand() });
    }
  }
}

export function addTown(city: City, rand: () => number): void {
  const roofs: Roof[] = [];
  for (const [index, row] of ROWS.entries()) {
    let az = SHORE.cityLeft + 0.6 + rand();
    while (az < SHORE.cityRight + 4) {
      const r = shoreRadius(az) + row.back + (rand() - 0.5) * 46;
      const envelope = skylineAt(az);
      const tower = rand() < row.tall * (0.35 + envelope / 110);
      const low = 8 + 15 * rand() ** 2 + (index > 1 ? 5 : 0);
      const h = tower
        ? low + (envelope * row.rise + 16) * (0.42 + 0.58 * rand() ** 0.8)
        : low + envelope * 0.1 * rand();
      const w = tower ? 24 + 20 * rand() : 22 + 34 * rand();
      const d = tower ? 22 + 16 * rand() : 16 + 18 * rand();
      const at = polar(az, r);
      // 街区ごとに向きを揃え、正面と側面の両方が見えるようにする
      const turn = Math.floor(az / 13) % 2 === 0 ? 0.42 : -0.3;
      const yaw = facing(az) + turn + (rand() - 0.5) * 0.12;
      const base = {
        ...at,
        yaw,
        panel: choose(rand(), tower ? TOWER_PANELS : LOW_PANELS),
        glow: tower ? 0.45 + 0.75 * rand() : 0.3 + 0.6 * rand(),
        wall: 0.35 + 0.65 * rand(),
        // 塔のいくつかは、壁を下から照らしている。上ほど暗い
        emit:
          tower && rand() < 0.4 ? dimmed(choose(rand(), WASH_COLORS), 0.02 + 0.04 * rand()) : DARK,
        fade: 0.35,
        route: 0,
      };
      // 高い塔の一部は、上の階を細くする
      const waist = tower && h > 80 && rand() < 0.45 ? 0.72 + 0.1 * rand() : 1;
      const slim = waist < 1 ? 0.68 : 1;
      city.boxes.push({ ...base, y: GROUND, w, d, h: h * waist });
      if (waist < 1) {
        city.boxes.push({
          ...base,
          y: GROUND + h * waist,
          w: w * slim,
          d: d * slim,
          h: h * (1 - waist),
        });
      }
      if (tower && h > 30) {
        roofs.push({ az, r, yaw, w: w * slim, d: d * slim, y: GROUND + h, wall: base.wall });
      }
      if (h > BEACON_HEIGHT) {
        const blink = 0.05 + 0.95 * rand();
        for (const side of [-0.42, 0.42]) {
          const across = side * slim * w;
          const corner = { x: at.x + Math.cos(yaw) * across, z: at.z - Math.sin(yaw) * across };
          addLight(city, corner, GROUND + h + 1.5, dimmed(LAMP.red, 0.85), 3, {
            blink,
            streak: 0.02,
          });
        }
      }
      // 看板・玄関・屋上の作業灯など、窓より強い灯
      if (rand() < (index < 3 ? 0.55 : 0.2)) {
        const color = dimmed(choose(rand(), SIGN_COLORS), 0.35 + 0.5 * rand());
        const front = polar(az + (rand() - 0.5) * 0.8, r - d * 0.6);
        const y = 4 + h * 0.85 * rand();
        addLight(city, front, y, color, 2.2 + 1.6 * rand(), { streak: 0.15 + 0.35 * rand() });
      }
      az += arcDegrees(w + 6 + 26 * rand() ** 2, r);
    }
  }
  for (const [from, to, back] of LOW_ROWS) {
    let az = from + rand();
    while (az < to) {
      const r = shoreRadius(az) + back + 40 * rand();
      const w = 40 + 60 * rand();
      city.boxes.push({
        ...polar(az, r),
        y: GROUND,
        w,
        d: 24,
        h: 10 + 26 * rand() ** 2,
        yaw: facing(az),
        panel: rand() < 0.6 ? PANELS.sparse : PANELS.home,
        glow: 0.4 + 0.5 * rand(),
        wall: 0.4 + 0.5 * rand(),
        emit: DARK,
        route: 0,
      });
      az += arcDegrees(w + 30 * rand(), r);
    }
  }
  addRooftops(city, roofs, rand);
  addHalls(city, rand);
}

function addHalls(city: City, rand: () => number): void {
  const { gap, spread, back, width, height } = HALLS;
  let az = SHORE.cityLeft + 1.5;
  while (az < SHORE.cityRight) {
    const w = mix(width[0], width[1], rand());
    const h = mix(height[0], height[1], rand());
    city.boxes.push({
      ...polar(az, shoreRadius(az) + back),
      y: GROUND,
      w,
      d: 20,
      h,
      yaw: facing(az),
      panel: rand() < 0.7 ? PANELS.corridor : PANELS.office,
      glow: 1.6 + 1.1 * rand(),
      wall: 0.8,
      emit: dimmed(choose(rand(), WASH_COLORS), 0.03 + 0.05 * rand()),
      fade: 0.6,
      route: 0,
    });
    az += arcDegrees(w, 1300) + gap + spread * rand() ** 1.5;
  }
}

/** 岸の街灯の並び：左右の端（度）・間隔（m）・明るさ */
const LAMP_ROWS = [
  [SHORE.cityLeft, SHORE.cityRight + 18, 33, 0.8],
  [SHORE.strait + 3, SHORE.cityLeft - 3, 53, 0.6],
  [SHORE.cape + 2, SHORE.strait - 1, 106, 0.55],
] as const;

export function addShoreLamps(city: City, rand: () => number): void {
  for (const [from, to, step, gain] of LAMP_ROWS) {
    for (let az = from; az < to; ) {
      const r = shoreRadius(az) + 9;
      // 灯の向き・木や建物の陰で、海へ届く光の量は 1 本ずつ違う。右の端で遠ざかる岸では薄れていく
      const seen = rand();
      const end = 1 - smooth(SHORE.cityRight + 2, SHORE.cityRight + 18, az);
      const color = dimmed(rand() < 0.68 ? LAMP.soft : LAMP.warm, gain * (0.6 + 0.5 * seen));
      addLight(city, polar(az, r), 7, color, 2.7, { streak: (0.12 + 0.6 * seen ** 2) * end });
      az += arcDegrees(step * (0.94 + 0.12 * rand()), r);
    }
  }
}
