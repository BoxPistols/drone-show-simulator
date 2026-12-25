import { screenValue } from '~/routes/show/scene/glsl';

/**
 * 光の量（線形。機体の光の芯が 1）→ 画面の値（0〜255）。式は観賞ページと同じ（scene/glsl.ts）。
 * 画素ごとに呼ぶので、先に表にしておく
 * @param max 使う範囲の上限。これより明るい分は上限の値になる
 */
export function toneTable(max: number, steps = 2048): (light: number) => number {
  const table = Float32Array.from(
    { length: steps },
    (_, i) => 255 * screenValue((i / (steps - 1)) * max)
  );
  const scale = (steps - 1) / max;
  return (light) => table[Math.min(steps - 1, (light * scale + 0.5) | 0)]!;
}
