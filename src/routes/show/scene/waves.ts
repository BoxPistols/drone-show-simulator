import { prng } from '~/lib/prng';

/**
 * 海面のさざ波の傾きを、端と端がつながる小さな画像に焼く（起動時に 1 回だけ）。
 * 毎フレーム波を計算する代わりに、この画像を大きさと向きを変えて重ね、少しずつずらして動かす。
 */

/** 画像の 1 辺（画素）。2 の累乗 */
export const WAVE_SIZE = 256;
/** 画像の値 0〜255 が表す傾きの幅。標準偏差の ±この倍数（小さいと大きな傾きが切れ、大きいと粗くなる） */
export const WAVE_RANGE = 3.5;

/** 重ねる波の数 */
const WAVE_COUNT = 40;
/** 画像の 1 辺に入る波の数の範囲。整数にすると端と端がつながる */
const K_MIN = 2;
const K_MAX = 19;
/** 波の進む向きのばらつき（ラジアン）。風下へ寄せつつ、縞に見えない程度に散らす（見た目） */
const HEADING_SPREAD = 1.25;
/** ゆるい濃淡を作る波の数と、1 辺に入る数の上限 */
const PATCH_COUNT = 14;
const PATCH_K = 5;

/** 波を 1 つ、2 枚の面に重みを付けて足す。cos(a+b) の加法定理で縦横に分け、三角関数の計算を 1 辺の分だけで済ませる */
function addWave(
  size: number,
  kx: number,
  kz: number,
  phase: number,
  layers: ReadonlyArray<readonly [out: Float32Array, weight: number]>
) {
  const cos = new Float32Array(size);
  const sin = new Float32Array(size);
  for (let x = 0; x < size; x++) {
    const a = (x / size) * Math.PI * 2 * kx + phase;
    cos[x] = Math.cos(a);
    sin[x] = Math.sin(a);
  }
  for (const [out, weight] of layers) {
    for (let z = 0; z < size; z++) {
      const a = (z / size) * Math.PI * 2 * kz;
      const c = Math.cos(a) * weight;
      const s = Math.sin(a) * weight;
      const row = z * size;
      for (let x = 0; x < size; x++) out[row + x]! += cos[x]! * c - sin[x]! * s;
    }
  }
}

const rms = (a: Float32Array) => {
  let sum = 0;
  for (const v of a) sum += v * v;
  return Math.sqrt(sum / a.length) || 1;
};

/**
 * 傾きの画像。R = x 方向、G = z 方向の傾き（128 が水平、標準偏差 1 に揃える）、B = 大きくゆるい濃淡、A = 255。
 * B は薄い雲・風の当たり方・陸の灯の密度の、大きなむらに使う
 */
export function bakeWaves(size = WAVE_SIZE): Uint8Array<ArrayBuffer> {
  const rand = prng(20260419);
  const n = size * size;
  const slopeX = new Float32Array(n);
  const slopeZ = new Float32Array(n);
  const patch = new Float32Array(n);

  for (let w = 0; w < WAVE_COUNT; w++) {
    const heading = (rand() + rand() - 1) * HEADING_SPREAD;
    // 短い波ほど数を多くする。傾きの強さは、短い波で少しずつ弱める
    const k = K_MIN + (K_MAX - K_MIN) * rand() ** 0.8;
    const kx = Math.round(Math.cos(heading) * k);
    const kz = Math.round(Math.sin(heading) * k);
    const phase = rand() * Math.PI * 2;
    const len = Math.hypot(kx, kz);
    if (len === 0) continue;
    const amplitude = 1 / len ** 0.35;
    addWave(size, kx, kz, phase, [
      [slopeX, (amplitude * kx) / len],
      [slopeZ, (amplitude * kz) / len],
    ]);
  }
  for (let w = 0; w < PATCH_COUNT; w++) {
    const kx = Math.round((rand() * 2 - 1) * PATCH_K);
    const kz = Math.round((rand() * 2 - 1) * PATCH_K);
    const phase = rand() * Math.PI * 2;
    const len = Math.hypot(kx, kz);
    if (len > 0) addWave(size, kx, kz, phase, [[patch, 1 / len]]);
  }

  // 傾きは 2 成分を合わせて標準偏差をそろえる（向きごとの強弱は残す）
  const slope = Math.hypot(rms(slopeX), rms(slopeZ)) / Math.SQRT2;
  const soft = rms(patch);
  const byte = (v: number) => Math.max(0, Math.min(255, Math.round(128 + (v / WAVE_RANGE) * 127)));
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    out[i * 4] = byte(slopeX[i]! / slope);
    out[i * 4 + 1] = byte(slopeZ[i]! / slope);
    out[i * 4 + 2] = byte(patch[i]! / soft);
    out[i * 4 + 3] = 255;
  }
  return out;
}
