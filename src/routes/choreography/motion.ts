import { DRONE_COUNT, findFormation } from '~/lib/formations';
import { EASING_FN } from '~/lib/easing';
import { TRANSITION } from '~/lib/formationMotion';
import { matchTo } from '~/lib/matching';
import {
  CENTER_Y,
  fBear,
  fCube,
  fDoubleHelix,
  fGalaxy,
  fHeart,
  fHelix,
  fSphere,
  fTorus,
  fWave,
  MIN_SEPARATION_M,
  TILT,
  tiltX,
  waveHeight,
} from '~/lib/shapes';
import type { EasingName, EditableFormation, FormationId } from '~/types/formations';
import { clamp, LIMITS } from './limits';

/**
 * 振付の動きの計算（画面に依存しない）。プレビューと経路の書き出しが同じ関数を使うので、
 * 画面で見た動きと書き出した座標が食い違わない。
 *
 * 演目は、始まった時点で形ができていて、終わりの数秒で次の演目の形へ移る。最後の演目は最初の演目へ戻る
 * （観賞ページと同じ組み立て。くり返し再生しても途切れない）。
 */

/** 広がりがこの値のとき、shapes.ts の大きさそのまま（m） */
const SPREAD_BASE_M = 55;
/** 最も低い機体も、海面からこれだけは離す（m）。見た目と安全側の余裕で決めた値 */
export const MIN_CLEARANCE_M = 5;

/** 移り変わりに使うのは、演目の長さのこの割合まで。形を見せる時間を残す */
const TRANSITION_MAX_SHARE = 0.6;

/** 出番のない機体が並ぶ、編隊の奥（-z）の発着場：中心までの距離・機体の間隔・高さ（m）と、1 列の機数 */
const PAD = { back: 110, pitch: 2, y: 1, columns: 30 } as const;

/** 発着場の 660 機ぶんの場所（xyz の並び、m） */
export const PAD_POINTS: Float32Array = new Float32Array(DRONE_COUNT * 3);
for (let i = 0; i < DRONE_COUNT; i++) {
  const rows = Math.ceil(DRONE_COUNT / PAD.columns);
  PAD_POINTS[i * 3] = ((i % PAD.columns) - (PAD.columns - 1) / 2) * PAD.pitch;
  PAD_POINTS[i * 3 + 1] = PAD.y;
  PAD_POINTS[i * 3 + 2] = (Math.floor(i / PAD.columns) - (rows - 1) / 2) * PAD.pitch - PAD.back;
}

/**
 * 波紋の格子は間隔が決まっているので、機数を減らすと小さくなる。ほかの形と同じく大きさを保つよう、
 * 間隔のほうを広げて、その場所の波の高さを付け直す
 */
function ripple(n: number): Float32Array {
  const out = fWave(n);
  const half = (p: Float32Array) => p.reduce((w, v, i) => (i % 3 === 0 ? Math.max(w, v) : w), 0);
  const widen = half(fWave(DRONE_COUNT)) / half(out);
  for (let o = 0; o < out.length; o += 3) {
    const x = out[o]! * widen;
    const along = (out[o + 2]! / Math.cos(TILT.wave)) * widen;
    const [y, z] = tiltX(0, along, TILT.wave);
    out[o] = x;
    out[o + 1] = CENTER_Y + y + waveHeight(Math.hypot(x, along), 0);
    out[o + 2] = z;
  }
  return out;
}

/**
 * 立方体の 12 本の辺は同じ数でないと、最後の辺だけ短くなる。割り切れない機数では多めに作り、
 * 余った分を 1 本の辺から 1 機ずつ、角の側から抜く
 */
function frame(n: number): Float32Array {
  const per = Math.ceil(n / 12);
  const extra = per * 12 - n;
  return fCube(per * 12).filter((_, i) => {
    const point = Math.floor(i / 3);
    return point % per < per - 1 || Math.floor(point / per) >= extra;
  });
}

const SHAPES: Readonly<Record<FormationId, (n: number) => Float32Array>> = {
  sphere: fSphere,
  helix: fHelix,
  torus: fTorus,
  wave: ripple,
  bear: fBear,
  dna: fDoubleHelix,
  cube: frame,
  heart: fHeart,
  galaxy: fGalaxy,
};

/** ある機数で作った形と、その大きさ（すべて m） */
export interface Shape {
  /** 機体の位置。xyz の並び */
  readonly points: Float32Array;
  /** 最も近い 2 機の距離 */
  readonly gap: number;
  /** 正面から見た幅の半分 */
  readonly halfWidth: number;
  /** 中心の軸から最も遠い機体までの水平の距離 */
  readonly radius: number;
  readonly low: number;
  readonly high: number;
}

function measure(points: Float32Array): Shape {
  const n = points.length / 3;
  let near = Infinity;
  let halfWidth = 0;
  let radius = 0;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3]!;
    const y = points[i * 3 + 1]!;
    const z = points[i * 3 + 2]!;
    halfWidth = Math.max(halfWidth, Math.abs(x));
    radius = Math.max(radius, Math.hypot(x, z));
    low = Math.min(low, y);
    high = Math.max(high, y);
    for (let j = 0; j < i; j++) {
      const dx = x - points[j * 3]!;
      const dy = y - points[j * 3 + 1]!;
      const dz = z - points[j * 3 + 2]!;
      near = Math.min(near, dx * dx + dy * dy + dz * dz);
    }
  }
  return { points, gap: Math.sqrt(near), halfWidth, radius, low, high };
}

const shapeCache = new Map<string, Shape>();

/** その機数で作り直した形。660 機のうち先頭だけを使うと形が欠けるので、機数ごとに全体を作る */
export function shapeOf(id: FormationId, count: number): Shape {
  const key = `${id}:${String(count)}`;
  let shape = shapeCache.get(key);
  if (!shape) {
    const full = count === DRONE_COUNT ? findFormation(id)?.targets : undefined;
    shape = measure(full ?? SHAPES[id](count));
    shapeCache.set(key, shape);
  }
  return shape;
}

/** つまみの値から決まる、実際の置き方（m） */
export interface Placement {
  readonly count: number;
  /** 形の倍率 */
  readonly scale: number;
  /** 編隊の中心の高さ */
  readonly altitude: number;
  readonly width: number;
  readonly bottom: number;
  readonly top: number;
  /** 中心の軸から最も遠い機体までの水平の距離 */
  readonly radius: number;
  /** この形と機数で選べる、広がりと高度の下限 */
  readonly minSpread: number;
  readonly minAltitude: number;
}

/**
 * 高度と広がりを形に当てはめる。機体どうしが近づきすぎる小ささと、海面に近づきすぎる低さにはしない
 * （下限は形と機数で変わる。つまみもこの下限から動かせる）。
 */
export function placementOf(f: EditableFormation): Placement {
  const count = Math.round(clamp(f.drones, LIMITS.drones.min, LIMITS.drones.max));
  const shape = shapeOf(f.typeId, count);
  // 切り上げの前に小さく引くのは、ちょうどの値が計算の誤差で 1 つ上に上がるのを防ぐため
  const minSpread = Math.max(
    LIMITS.spread.min,
    Math.ceil((SPREAD_BASE_M * MIN_SEPARATION_M) / shape.gap - 1e-3)
  );
  const spread = clamp(f.spread, minSpread, LIMITS.spread.max);
  const scale = spread / SPREAD_BASE_M;
  const minAltitude = Math.max(
    LIMITS.altitude.min,
    Math.ceil(MIN_CLEARANCE_M + (CENTER_Y - shape.low) * scale - 1e-3)
  );
  const altitude = clamp(f.altitude, minAltitude, LIMITS.altitude.max);
  return {
    count,
    scale,
    altitude,
    width: shape.halfWidth * 2 * scale,
    bottom: altitude + (shape.low - CENTER_Y) * scale,
    top: altitude + (shape.high - CENTER_Y) * scale,
    radius: shape.radius * scale,
    minSpread,
    minAltitude,
  };
}

// 演目は書き換えずに作り直す（store.ts）ので、同じ演目なら計算し直さなくてよい
const positionCache = new WeakMap<EditableFormation, Float32Array>();

/** 出番のある機体の位置（xyz の並び、m）。長さは機数 × 3 */
export function positionsOf(f: EditableFormation): Float32Array {
  const cached = positionCache.get(f);
  if (cached) return cached;
  const { count, scale, altitude } = placementOf(f);
  const { points } = shapeOf(f.typeId, count);
  const out = new Float32Array(count * 3);
  for (let o = 0; o < out.length; o += 3) {
    out[o] = points[o]! * scale;
    out[o + 1] = (points[o + 1]! - CENTER_Y) * scale + altitude;
    out[o + 2] = points[o + 2]! * scale;
  }
  positionCache.set(f, out);
  return out;
}

const routeCache = new Map<string, Uint16Array>();

/**
 * 次の形へ移るときの行き先。k 番の点にいる機体は、次の形の route[k] 番の点へ飛ぶ。
 * 機数が増えるときは、k が今の機数を超えた分が発着場から来る。減るときは、行き先が次の機数を超えた分が発着場へ帰る。
 *
 * 移動距離の 2 乗の合計が小さくなる組み合わせ（lib/matching.ts）を選ぶ。形全体の大きさや高さを変えても
 * 選び方は変わらないので、形と機数の組み合わせごとに 1 回だけ計算する
 */
export function routeOf(from: EditableFormation, to: EditableFormation): Uint16Array {
  const a = placementOf(from).count;
  const b = placementOf(to).count;
  const key = `${from.typeId}:${String(a)}>${to.typeId}:${String(b)}`;
  let route = routeCache.get(key);
  if (!route) {
    const n = Math.max(a, b);
    route = matchTo(
      withPad(shapeOf(from.typeId, a).points, n),
      withPad(shapeOf(to.typeId, b).points, n)
    );
    routeCache.set(key, route);
  }
  return route;
}

/** 点を n 個に増やす。足りない分は発着場の中心に置く */
function withPad(points: Float32Array, n: number): Float32Array {
  if (points.length === n * 3) return points;
  const out = new Float32Array(n * 3);
  out.set(points);
  for (let o = points.length; o < out.length; o += 3) out.set([0, PAD.y, -PAD.back], o);
  return out;
}

/** 次の形への移り変わりにかける時間（秒）。速さ 1 倍で、観賞ページと同じ時間になる */
export function transitionSeconds(f: Pick<EditableFormation, 'speed' | 'dur'>): number {
  const speed = clamp(f.speed, LIMITS.speed.min, LIMITS.speed.max);
  return Math.min(TRANSITION.total / speed, f.dur * TRANSITION_MAX_SHARE);
}

/** その長さの演目で選べる、いちばん遅い速さ（倍）。これより遅くしても、かける時間は延びない */
export function slowestSpeed(dur: number): number {
  const { min, max, step } = LIMITS.speed;
  const speed = TRANSITION.total / (dur * TRANSITION_MAX_SHARE);
  // 切り上げの前に小さく引くのは、ちょうどの値が計算の誤差で 1 つ上に上がるのを防ぐため
  return clamp(Math.ceil(speed / step - 1e-6) * step, min, max);
}

/** 再生位置で起きていること */
export interface Moment {
  /** いまの演目と、次に移る先 */
  readonly index: number;
  readonly next: number;
  /** 演目が始まってからの時間（秒） */
  readonly local: number;
  /** 移り変わりにかける時間のうち、過ぎた割合（0〜1） */
  readonly progress: number;
  /** 次の形へ移った割合。弾む曲線では一時的に 1 を超える */
  readonly mix: number;
}

export function indexAt(starts: readonly number[], t: number): number {
  let idx = 0;
  for (let i = 0; i < starts.length; i++) if (t >= starts[i]!) idx = i;
  return idx;
}

export function momentAt(
  formations: readonly EditableFormation[],
  starts: readonly number[],
  t: number
): Moment {
  const index = indexAt(starts, t);
  const next = (index + 1) % formations.length;
  const f = formations[index]!;
  const local = Math.max(0, t - starts[index]!);
  const seconds = transitionSeconds(f);
  const progress = clamp((local - (f.dur - seconds)) / seconds, 0, 1);
  return { index, next, local, progress, mix: EASING_FN[f.easing](progress) };
}

const slopeCache = new Map<EasingName, number>();

/** 曲線の最も急な所の傾き。一定なら 1 で、移動の速さが平均の何倍になるかを表す */
export function steepest(easing: EasingName): number {
  const known = slopeCache.get(easing);
  if (known !== undefined) return known;
  const fn = EASING_FN[easing];
  const STEPS = 1000; // 曲線を分ける数。弾む曲線の最も急な所も 0.1% 以内の誤差で出る
  let best = 0;
  for (let i = 0; i < STEPS; i++) {
    best = Math.max(best, Math.abs(fn((i + 1) / STEPS) - fn(i / STEPS)) * STEPS);
  }
  slopeCache.set(easing, best);
  return best;
}

/** 移り変わりで最も速く動く機体の速さ（m/s）。機体はまっすぐ動くので、距離 × 曲線の傾き ÷ 時間 */
export function topSpeed(from: EditableFormation, to: EditableFormation): number {
  const a = positionsOf(from);
  const b = positionsOf(to);
  let far = 0;
  routeOf(from, to).forEach((j, k) => {
    const p = k * 3 < a.length ? a : PAD_POINTS;
    const q = j * 3 < b.length ? b : PAD_POINTS;
    const d = Math.hypot(
      p[k * 3]! - q[j * 3]!,
      p[k * 3 + 1]! - q[j * 3 + 1]!,
      p[k * 3 + 2]! - q[j * 3 + 2]!
    );
    far = Math.max(far, d);
  });
  return (far * steepest(from.easing)) / transitionSeconds(from);
}
