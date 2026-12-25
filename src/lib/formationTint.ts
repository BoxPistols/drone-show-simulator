/**
 * 演目の形に沿った色の割り当て。
 *
 * 機体の番号順に色を配ると、隣り合う機体の色がばらばらになって形が読めない。
 * 形の中の位置（高さ・中心からの距離・腕・部品）から、色の並びのどこを使うかを決め、2〜3 色を連続して移す。
 */
import {
  BEAR,
  CENTER_Y,
  CUBE_YAW,
  DNA,
  GALAXY,
  HEART,
  TILT,
  bearPart,
  dnaAngle,
  waveHeight,
} from './shapes';
import type { FormationId } from '~/types/formations';

/** 1 機の色の決め方。色の並び（0=主、1=副、2=差し色）、並びの中の位置（0..1）、明るさ（0..1） */
export type Tint = readonly [ramp: 0 | 1 | 2, u: number, level: number];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** 熊の部品ごとの色の並びと明るさ。頭の中を暗くして、輪郭と目鼻を浮かせる（明るさは見た目） */
function bearTint(x: number, y: number): Tint {
  // 顔の下ほど濃く、上ほど淡い
  const u = clamp01((y + BEAR.head.ry) / (BEAR.head.ry * 2.2));
  switch (bearPart(x, y)) {
    case 'eye':
      return [2, 1, 1];
    case 'nose':
      return [1, 1, 1];
    case 'muzzle':
      return [2, 0, 0.8];
    case 'innerEar':
      return [1, 0.4, 0.55];
    case 'outline':
      return [0, 0.35 + 0.65 * u, 1];
    default:
      return [0, 0.1 + 0.5 * u, 0.34];
  }
}

/**
 * 静止した形での位置 (x, y, z)（m）から色の決め方を返す。t は形の動きの進み（秒）で、波紋だけが使う
 */
export function formationTint(id: FormationId, x: number, y: number, z: number, t = 0): Tint {
  switch (id) {
    case 'sphere':
      return [0, clamp01((y - 5) / 110), 1];
    case 'helix':
      return [0, clamp01((y - 10) / 120), 1];
    case 'torus': {
      // 傾きを戻し、管の断面で外側から内側へ移す
      const c = Math.cos(TILT.torus);
      const s = Math.sin(TILT.torus);
      const flat = Math.hypot(x, z * c + (y - CENTER_Y) * s);
      return [0, clamp01((71 - flat) / 32), 1];
    }
    case 'wave':
      // 谷から山へ。波と一緒に色も動く
      return [0, clamp01(waveHeight(Math.hypot(x, z / Math.cos(TILT.wave)), t) / 13 + 0.5), 1];
    case 'bear':
      return bearTint(x, y - CENTER_Y);
    case 'dna': {
      const r = Math.hypot(x, z);
      const u = clamp01((y - DNA.bottom) / DNA.height);
      if (r < DNA.radius * 0.9) return [2, 0.5, 0.6];
      const side = Math.cos(Math.atan2(z, x) - dnaAngle(y));
      return [side > 0 ? 0 : 1, u, 1];
    }
    case 'cube': {
      // 始まりの向きを戻し、対角の頂点から頂点へ
      const c = Math.cos(CUBE_YAW);
      const s = Math.sin(CUBE_YAW);
      return [0, clamp01((x * (c + s) + (y - CENTER_Y) + z * (c - s)) / 300 + 0.5), 1];
    }
    case 'heart': {
      // 外側の輪郭が濃く、内側ほど淡い
      const layer = Math.round(z / HEART.relief);
      return [0, clamp01(layer / 2 + (y - HEART.centerY) / 700), layer === 0 ? 1 : 0.75];
    }
    case 'galaxy': {
      const c = Math.cos(TILT.galaxy);
      const s = Math.sin(TILT.galaxy);
      const r = Math.hypot(x, z * c + (y - CENTER_Y) * s);
      const u = clamp01(r / GALAXY.outer);
      return [0, u, 1 - 0.45 * u];
    }
  }
}
