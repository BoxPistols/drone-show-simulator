import { prng } from '~/lib/prng';
import { type Panel, PANELS } from './layout';
import type { Rgb } from './sky';

/**
 * 建物の壁に貼る、窓明かりの画像（起動時に 1 回だけ作る）。
 * 1 階・1 区画を CELL × CELL 画素で描き、縮小した画像（ミップマップ）を使って、遠くの窓がちらつかないようにする。
 * 横に 4 種類の並び（廊下灯・住宅・事務所・ほぼ消灯）を並べ、縦は階を繰り返す
 */

/** 1 区画の画素数と、1 種類あたりの列の数・階の数 */
export const CELL = 4;
export const PANEL_COLUMNS = 32;
export const PANEL_FLOORS = 64;
export const FACADE_W = CELL * PANEL_COLUMNS * 4;
export const FACADE_H = CELL * PANEL_FLOORS;
/** 1 区画の幅と 1 階の高さ（m） */
export const COLUMN_M = 3.2;
export const FLOOR_M = 3.5;

/** 灯の色（線形 RGB）。電球色・温白色・昼白色・昼光色 */
const BULB: Rgb = [1, 0.6, 0.28];
const SOFT: Rgb = [1, 0.8, 0.54];
const WHITE: Rgb = [1, 0.93, 0.8];
const DAY: Rgb = [0.78, 0.9, 1];

export function bakeFacades(): Uint8Array<ArrayBuffer> {
  const rand = prng(415);
  const out = new Uint8Array(FACADE_W * FACADE_H * 4);
  /** 種類 panel の (列, 階) の区画に、左下 (x, y) から w × h 画素の窓を描く */
  const paint = (
    panel: Panel,
    column: number,
    floor: number,
    [x, y, w, h]: readonly [number, number, number, number],
    c: Rgb,
    k: number
  ) => {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) {
        const px = (panel * PANEL_COLUMNS + column) * CELL + i;
        const o = ((floor * CELL + j) * FACADE_W + px) * 4;
        for (let ch = 0; ch < 3; ch++) out[o + ch] = Math.min(255, Math.round(c[ch]! * k * 255));
      }
    }
  };
  /** 暗い窓ほど多い明るさの分布 */
  const dim = (low: number, high: number) => low + (high - low) * rand() ** 1.7;
  for (let floor = 0; floor < PANEL_FLOORS; floor++) {
    // 事務所は階ごとに色が揃う。点いている階と、ほとんど消えた階がある
    const officeTone = rand() < 0.62 ? WHITE : rand() < 0.6 ? SOFT : DAY;
    const officeLight = dim(0.24, 0.85);
    const busy = rand() < 0.5 ? 0.68 : 0.16;
    let lit = false;
    for (let column = 0; column < PANEL_COLUMNS; column++) {
      // 隣と同じ部屋なら、同じように点いているか消えている
      if (rand() < 0.6) lit = rand() < busy;
      if (lit) {
        const light = officeLight * (0.35 + 0.65 * rand());
        paint(PANELS.office, column, floor, [0, 1, 3, 2], officeTone, light);
      }
      // 廊下灯：各階の同じ位置に、同じ色の小さな灯。間にときどき部屋の窓
      if (column % 2 === 0) paint(PANELS.corridor, column, floor, [1, 2, 2, 1], SOFT, 0.42);
      else if (rand() < 0.16)
        paint(PANELS.corridor, column, floor, [1, 1, 2, 2], BULB, dim(0.15, 0.8));
      const tone = rand();
      const home = tone < 0.58 ? BULB : tone < 0.86 ? SOFT : DAY;
      if (rand() < 0.42) paint(PANELS.home, column, floor, [1, 1, 2, 2], home, dim(0.2, 1));
      if (rand() < 0.14) paint(PANELS.sparse, column, floor, [1, 1, 2, 2], home, dim(0.25, 1));
    }
  }
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}

/** 種類ごとの、壁全体をならした明るさ。海に映る筋の強さに使う */
export function panelAverages(image: Uint8Array): Rgb[] {
  return Object.values(PANELS).map((panel) => {
    const sum = [0, 0, 0];
    const w = PANEL_COLUMNS * CELL;
    for (let y = 0; y < FACADE_H; y++) {
      for (let x = panel * w; x < (panel + 1) * w; x++) {
        for (let ch = 0; ch < 3; ch++) sum[ch]! += image[(y * FACADE_W + x) * 4 + ch]!;
      }
    }
    const n = w * FACADE_H * 255;
    return [sum[0]! / n, sum[1]! / n, sum[2]! / n] as const;
  });
}
