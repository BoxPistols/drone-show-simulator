/**
 * 演目の途中の、形そのものの動き。止まった形（targets）と演目の中の時刻から、その時の座標を作る純粋関数。
 *
 * 回転は形を保ったまま全体を回すので、機体の間隔は変わらない。波紋は上下にしか動かず、水平の間隔（格子の間隔）を保つ。
 * 心臓は広がる向きにだけ息をするので、間隔は縮まない。
 */
import { CENTER_Y, HEART, TILT, waveHeight } from './shapes';
import type { FormationId } from '~/types/formations';

/** 演目の切り替え。lead は切り替えの何秒前に動き始めるか、total は動き始めてから全機が着くまで（秒） */
export const TRANSITION = { lead: 4.5, total: 10 } as const;

/**
 * 回る演目。rate は角速度（ラジアン/秒）で、いちばん外の機体が 4〜5m/s になる値。tilt は回転軸の傾き（形の傾きと同じ）。
 * 全部同じ向きに回す。向きをそろえると、切り替えの間も前後の形が一緒に回り、機体の道すじが絡まない
 */
const SPIN: Partial<Record<FormationId, { rate: number; tilt: number }>> = {
  sphere: { rate: 0.085, tilt: 0 },
  helix: { rate: 0.15, tilt: 0 },
  torus: { rate: 0.065, tilt: TILT.torus },
  dna: { rate: 0.16, tilt: 0 },
  cube: { rate: 0.07, tilt: 0 },
  galaxy: { rate: 0.065, tilt: TILT.galaxy },
};

/** 心臓の息。広がる割合と周期（秒）。いちばん外の機体で 1 秒に 2m ほど */
const BREATH = { amount: 0.03, period: 3.2 } as const;

/** x が a から b へ進む間に 0 から 1 へなめらかに速くなる動きの、x までに進む量 */
function rampUp(x: number, a: number, b: number): number {
  if (x <= a) return 0;
  if (x >= b) return x - (a + b) / 2;
  const u = (x - a) / (b - a);
  return (b - a) * u * u * u * (1 - u / 2);
}

/**
 * 演目に入ってから local 秒（切り替え前は負）のとき、形の動きがどこまで進んでいるか（秒）。
 * 全機が着くころに動き始め、次の演目へ飛び立つころに止まる。飛んでいる間は前後の形が止まっているので、
 * 機体の割り当て（matching.ts）で決めた道すじが崩れない
 */
export function motionClock(local: number, dur: number): number {
  const leave = dur - TRANSITION.lead;
  return rampUp(local, 2.5, 6.5) - rampUp(local, leave - 2.5, leave + 1.5);
}

/** 演目 id の、形の動きが t 秒ぶん進んだときの座標を out に書く。rest は止まった形（targets） */
export function poseAt(id: FormationId, rest: Float32Array, t: number, out: Float32Array): void {
  const spin = SPIN[id];
  if (spin) {
    const a = spin.rate * t;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const ct = Math.cos(spin.tilt);
    const st = Math.sin(spin.tilt);
    // 傾きを戻す → 縦の軸で回す → 傾け直す、を 1 つの行列にまとめる
    const m00 = ca;
    const m01 = sa * st;
    const m02 = sa * ct;
    const m10 = -sa * st;
    const m11 = ct * ct + st * st * ca;
    const m12 = st * ct * (ca - 1);
    const m20 = -sa * ct;
    const m22 = st * st + ct * ct * ca;
    for (let o = 0; o < rest.length; o += 3) {
      const x = rest[o]!;
      const y = rest[o + 1]! - CENTER_Y;
      const z = rest[o + 2]!;
      out[o] = m00 * x + m01 * y + m02 * z;
      out[o + 1] = m10 * x + m11 * y + m12 * z + CENTER_Y;
      out[o + 2] = m20 * x + m12 * y + m22 * z;
    }
    return;
  }
  out.set(rest);
  if (id === 'wave') {
    for (let o = 0; o < rest.length; o += 3) {
      const d = Math.hypot(rest[o]!, rest[o + 2]! / Math.cos(TILT.wave));
      out[o + 1] = rest[o + 1]! + waveHeight(d, t) - waveHeight(d, 0);
    }
  } else if (id === 'heart') {
    const k = 1 + BREATH.amount * Math.sin((Math.PI * t) / BREATH.period) ** 2;
    for (let o = 0; o < rest.length; o += 3) {
      out[o] = rest[o]! * k;
      out[o + 1] = HEART.centerY + (rest[o + 1]! - HEART.centerY) * k;
      out[o + 2] = rest[o + 2]! * k;
    }
  }
}
