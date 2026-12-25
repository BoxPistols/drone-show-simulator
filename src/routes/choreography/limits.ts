import { DRONE_COUNT } from '~/lib/formations';

/** つまみの範囲。ファイルや保存から読んだ値も、同じ範囲に収める */
export const LIMITS = {
  /** 演目の長さ（秒）。ファイルから読んだ長い演目では、上限をその長さまで広げる（longestDur） */
  dur: { min: 5, max: 120, step: 1 },
  /** 使う機数（機） */
  drones: { min: 60, max: DRONE_COUNT, step: 10 },
  /** 編隊の中心の高さ（m） */
  altitude: { min: 30, max: 150, step: 1 },
  /** 広がり（m）。55 で shapes.ts の大きさそのまま */
  spread: { min: 20, max: 120, step: 1 },
  /** 次の形への移り変わりの速さ（倍） */
  speed: { min: 0.3, max: 2.5, step: 0.1 },
  /** 曲の速さ（1 分あたりの拍） */
  bpm: { min: 30, max: 300, step: 1 },
} as const;

export type LimitKey = keyof typeof LIMITS;

/** 1 つの公演に入れられる演目の数。壊れたファイルで画面が固まらないための上限（通常は 10 前後） */
export const MAX_FORMATIONS = 60;
/** 1 つの演目の長さとして受け付ける上限（秒）。壊れたファイルのための値で、つまみの上限（LIMITS.dur）とは別 */
export const MAX_DUR_S = 3600;

export const DEFAULT_BPM = 120;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * つまみで選べる、いちばん長い長さ（秒）。120 秒より長い演目では、動かし始めの長さ（from）まで。
 * いまの長さから決めると、縮めている間に上限も縮んで、つまみが指から離れ、元の長さへ戻せなくなる
 */
export function longestDur(from: number): number {
  return Math.max(LIMITS.dur.max, Math.ceil(from));
}

/** 範囲に収める。数でなければ null */
export function within(key: LimitKey, v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return clamp(v, LIMITS[key].min, LIMITS[key].max);
}
