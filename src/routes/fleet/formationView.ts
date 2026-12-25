import { FORMATIONS } from '~/lib/formations';

/**
 * 9 演目を観客席の側から見た小さな図。三次元の舞台は観賞ページにしか無いので、点の位置だけを平面に写す。
 * 平たい形（円環・波紋・銀河）は座標そのものが観客席へ傾けてあるので、正面から写すだけで形が分かる。
 */

/** 図の範囲（m）。左右は中心から 76、上の端は高さ 140、下の端は海面。全演目で揃えて大きさを比べられるようにする */
const HALF_WIDTH = 76;
const TOP = 140;

export const VIEW_BOX = [-HALF_WIDTH, -TOP, HALF_WIDTH * 2, TOP].join(' ');

export interface FormationView {
  name: string;
  /** 全機の位置を 1 本の path にまとめたもの（要素を機体の数だけ作らない） */
  path: string;
}

let cache: readonly FormationView[] | null = null;

/** 作ってあれば返す。まだなら null */
export function readyViews(): readonly FormationView[] | null {
  return cache;
}

/** 9 演目の図。初回は座標の計算を伴い、画面が一瞬止まる重さがある */
export function buildViews(): readonly FormationView[] {
  cache ??= FORMATIONS.map(({ jp, targets }) => {
    let path = '';
    for (let o = 0; o < targets.length; o += 3) {
      path += `M${targets[o]!.toFixed(1)} ${(-targets[o + 1]!).toFixed(1)}h0`;
    }
    return { name: jp, path };
  });
  return cache;
}

/** その機体の、演目ごとの図の中の位置と高さ（m） */
export function placesOf(slot: number): { x: number; y: number; altitude: number }[] {
  return FORMATIONS.map(({ targets }) => {
    const height = targets[slot * 3 + 1]!;
    return { x: targets[slot * 3]!, y: -height, altitude: Math.round(height) };
  });
}
