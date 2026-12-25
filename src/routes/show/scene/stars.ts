import { prng } from '~/lib/prng';
import { wrapDegrees } from './sky';

/** 星の数。街明かりのある湾で見える程度に抑え、数ではなく明るさの差で夜空に見せる（見た目） */
export const STAR_COUNT = 900;
/** これより低い星は置かない（度）。低い空は街明かりともやで見えない */
const MIN_ELEVATION = 4;
/** 最も暗い星と最も明るい星の明るさ（線形。機体の光の芯が 1） */
const DIMMEST = 0.09;
const BRIGHTEST = 0.9;

export interface StarField {
  /** 向き（長さ 1）。xyz の並び。明るい順なので、数を減らすときは先頭から使う */
  directions: Float32Array;
  /** 明るさを掛けた色（線形 RGB） */
  colors: Float32Array;
}

/**
 * 地平より上だけに散らした星。
 * 明るさは u^-0.8（1 等級暗くなるごとに数が約 3 倍になる、実際の星の数え上げに近い分布）で、暗い星ほど多い。
 * 低い空ほど空気を長く通って暗くなり、街の側の低い空ではさらに見えにくくする
 */
export function makeStars(count = STAR_COUNT): StarField {
  const rand = prng(660);
  const floor = Math.sin((MIN_ELEVATION * Math.PI) / 180);
  const stars = Array.from({ length: count }, () => {
    // 仰角の正弦を一様に取ると、空のどこでも同じ密度になる
    const y = floor + (1 - floor) * rand();
    const azimuth = rand() * 360 - 180;
    const flat = Math.sqrt(1 - y * y);
    const raw = Math.min(BRIGHTEST, DIMMEST * Math.max(rand(), 1e-4) ** -0.8);
    // 空気の厚み（1/sin 仰角）で弱まる分。0.22 は薄いもやのある空の目安（見た目）
    const air = Math.exp(0.22 - 0.22 / y);
    const washed = 1 - 0.85 * Math.exp(-((wrapDegrees(azimuth) / 70) ** 2) - y / 0.28);
    const light = raw * air * washed;
    // 青白い星が多く、ときどき橙がかった星が混ざる
    const warm = rand() ** 3;
    const a = (azimuth * Math.PI) / 180;
    return {
      at: [Math.sin(a) * flat, y, -Math.cos(a) * flat],
      color: [0.86 + 0.14 * warm, 0.93 - 0.06 * warm, 1 - 0.34 * warm].map((c) => c * light),
      light,
    };
  }).sort((a, b) => b.light - a.light);

  const directions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  stars.forEach((s, i) => {
    directions.set(s.at, i * 3);
    colors.set(s.color, i * 3);
  });
  return { directions, colors };
}
