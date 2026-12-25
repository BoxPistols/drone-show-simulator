import type { Rgb } from './sky';

/**
 * 街・橋・船の配置に共通の型と、湾の形（three に依存しない）。長さは m、海面が y = 0、編隊の中心が原点。
 * 方位は -z（街の正面）を 0 度、+x の側を正とする。どれも架空の湾で、実在の街や橋の寸法ではない。
 *
 * three に依存しない計算（空・街・窓・星・灯の色）は、振付のプレビュー（choreography/scene2d.ts）も使う
 */

const RAD = Math.PI / 180;

/**
 * 観客席：原点からの距離と、目の高さ（m）。6m は岸壁の上に立つ高さの目安。reach は、カメラが原点から離れられる限り（m）。
 * カメラの動き（hooks/cameraRig.ts）も同じ値を使う
 */
export const SEAT = { distance: 320, eye: 6, reach: 760 } as const;

/** 窓の並び方。窓の画像（facade.ts）の列の番号と対 */
export const PANELS = { corridor: 0, home: 1, office: 2, sparse: 3 } as const;
export type Panel = (typeof PANELS)[keyof typeof PANELS];

export interface Box {
  x: number;
  z: number;
  /** 底の高さ */
  y: number;
  /** 幅・奥行き・高さ */
  w: number;
  d: number;
  h: number;
  /** 向き（ラジアン、y 軸まわり） */
  yaw: number;
  /** 窓の並び。null は窓なし（橋・船） */
  panel: Panel | null;
  /** 窓明かりの強さ。1 で窓の画像のとおり */
  glow: number;
  /** 壁が空の光を返す割合 */
  wall: number;
  /** 窓とは別に、壁の全面が出す光（線形 RGB）。橋の塔の照明など */
  emit: Rgb;
  /** 壁の上端の光が、下端の何倍か。省くと上まで同じ明るさ */
  fade?: number;
  /** 船の航路の番号（1 から）。0 は動かない */
  route: number;
  /** 宙に浮いていて、下の縁の向こうに空や海が見えるか（橋の桁と横梁） */
  floating?: boolean;
}

/** 遠くの山と岬の輪郭。方位の順に [方位, 高さ m] を並べた帯 */
export interface Ridge {
  radius: number;
  /** 山肌が空の光を返す割合 */
  wall: number;
  points: ReadonlyArray<readonly [azimuth: number, height: number]>;
}

export interface Light {
  x: number;
  y: number;
  z: number;
  /** 線形 RGB。機体の光の芯が 1 */
  color: Rgb;
  /** 直径 */
  size: number;
  /** 明滅のずれ（0 より大きく 1 以下）。0 は点きっぱなし */
  blink: number;
  /** 船の航路の番号。0 は動かない */
  route: number;
  /** 海に引く縦の筋の強さ。0 なら引かない */
  streak: number;
}

/** 陸の縁の 1 点：方位と、手前の岸・陸の奥の端までの距離（m）、街の灯の割合 */
export interface Coast {
  azimuth: number;
  near: number;
  far: number;
  town: number;
}

export interface City {
  boxes: Box[];
  ridges: Ridge[];
  lights: Light[];
}

/** 灯の色（線形 RGB）。電球色・温白色・昼白色と、航空障害灯や舷灯の赤と緑 */
export const LAMP = {
  warm: [1, 0.62, 0.3],
  soft: [1, 0.8, 0.55],
  cool: [0.86, 0.94, 1],
  red: [1, 0.075, 0.035],
  green: [0.09, 0.9, 0.42],
} as const satisfies Record<string, Rgb>;

export const DARK: Rgb = [0, 0, 0];

export const dimmed = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (from: number, to: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** 方位（度）と原点からの距離の場所 */
export function polar(azimuth: number, radius: number): { x: number; z: number } {
  return { x: Math.sin(azimuth * RAD) * radius, z: -Math.cos(azimuth * RAD) * radius };
}

/** 原点から半径 r の輪に沿って長さ s 進む角度（度） */
export const arcDegrees = (s: number, r: number) => s / r / RAD;

/** 正面を原点に向ける向き */
export const facing = (azimuth: number) => -azimuth * RAD;

/** 灯を 1 つ足す。明滅・航路・海の筋は、要る物だけ渡す */
export function addLight(
  city: City,
  at: { x: number; z: number },
  y: number,
  color: Rgb,
  size: number,
  more: Partial<Pick<Light, 'blink' | 'route' | 'streak'>> = {}
): void {
  city.lights.push({ x: at.x, z: at.z, y, color, size, blink: 0, route: 0, streak: 0, ...more });
}

/** 街の地面の高さ（m）。岸壁の分だけ海面より高い */
export const GROUND = 2;

/** 岸の区切り（度）：街の左右の端・橋がまたぐ水路の奥の端・岬の先 */
export const SHORE = { cityLeft: -41, cityRight: 60, strait: -70, cape: -92 } as const;

/** 岸が無い方角の「岸までの距離」。これより先は見えないほど遠い */
const OPEN_SEA = 60_000;
/** 水路の奥に見える岸と、右の端で遠ざかった岸までの距離 */
const STRAIT_SHORE = 2350;
const FAR_SHORE = 4200;

/** 原点から岸までの距離。街の正面はゆるく出入りし、橋の下は水路で奥まり、沖の側には岸が無い */
export function shoreRadius(azimuth: number): number {
  const { cityLeft, cityRight, strait, cape } = SHORE;
  const wave = 38 * Math.sin(azimuth * 0.21 + 0.8) + 22 * Math.sin(azimuth * 0.53 + 2.1);
  if (azimuth < cape || azimuth > cityRight + 34) return OPEN_SEA;
  if (azimuth < strait) return 1350 + wave;
  if (azimuth < cityLeft) {
    const inside = Math.min(
      smooth(strait, strait + 3, azimuth),
      smooth(cityLeft, cityLeft - 3, azimuth)
    );
    return mix(1330 + wave, STRAIT_SHORE, inside);
  }
  // 右の端では、もやに隠れる遠さまで離れていく
  const away = 26_000 * smooth(cityRight + 24, cityRight + 34, azimuth) ** 2;
  return mix(1270 + wave, FAR_SHORE, smooth(cityRight, cityRight + 26, azimuth)) + away;
}

/** 原点から陸の奥の端までの距離。岬は細長く、裏側はまた海になる。ほかの方角では、もやに隠れる所まで陸が続く */
export function landEnd(azimuth: number): number {
  const { strait, cape } = SHORE;
  const depth = 100 + 560 * smooth(cape, cape + 9, azimuth);
  // 岬の付け根で限りなく厚くなり、奥の陸につながる
  const root = smooth(strait - 14, strait + 2, azimuth);
  return Math.min(OPEN_SEA, shoreRadius(azimuth) + depth / (1 - root));
}

/** 陸に敷く街の灯の割合。岬には人家が無く、街の右の端から先は減っていく */
export function townShare(azimuth: number): number {
  const { cityRight, strait } = SHORE;
  return smooth(strait - 2, strait + 4, azimuth) * smooth(cityRight + 30, cityRight + 8, azimuth);
}

/** 陸の縁を左の端から順にたどる。岸が 3 度のうちに 1km 奥まる水路の両側は、角張らないよう細かくする */
export function coastline(): Coast[] {
  const { cape, strait, cityLeft, cityRight } = SHORE;
  const list: Coast[] = [];
  for (let azimuth = cape; azimuth <= cityRight + 34; ) {
    const near = shoreRadius(azimuth);
    list.push({ azimuth, near, far: landEnd(azimuth), town: townShare(azimuth) });
    const steep = [strait + 1.5, cityLeft - 1.5].some((middle) => Math.abs(azimuth - middle) < 2.5);
    azimuth += steep ? 0.25 : 2;
  }
  return list;
}
