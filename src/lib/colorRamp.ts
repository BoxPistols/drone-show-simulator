/**
 * 色のなめらかな移り変わり。機体の色は線形の RGB（0..1、光の量に比例する値）で扱い、画面へ出すときに sRGB に直す。
 *
 * 2 色の間は OKLab で補間する。sRGB の数値をそのまま平均すると、青と黄の間が灰色に沈むなど、途中の色が濁るため。
 * OKLab の行列は Björn Ottosson「A perceptual color space for image processing」（2020）。
 * sRGB の折れ線と指数は IEC 61966-2-1。
 */

/** 色の表の段数。64 段あれば、隣どうしの差は 8 ビットの画面でほぼ 1 段に収まる */
export const RAMP_STEPS = 64;

/** sRGB の値（0..1）→ 線形の値（0..1） */
export function srgbToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** 線形の値（0..1）→ sRGB の値（0..1） */
export function linearToSrgb(c: number): number {
  return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
}

/** #rrggbb → 線形の RGB（0..1） */
export function hexToLinear(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [
    srgbToLinear(((v >> 16) & 255) / 255),
    srgbToLinear(((v >> 8) & 255) / 255),
    srgbToLinear((v & 255) / 255),
  ];
}

function linearToOklab(r: number, g: number, b: number): [number, number, number] {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * 等間隔に並べた 2 色以上を、OKLab で補間した表にする。
 * 返すのは RAMP_STEPS 段 × 線形の RGB。画面で出せない色になった所は 0..1 に収める
 */
export function buildRamp(hexes: readonly string[]): Float32Array {
  const labs = hexes.map((h) => linearToOklab(...hexToLinear(h)));
  const out = new Float32Array(RAMP_STEPS * 3);
  for (let i = 0; i < RAMP_STEPS; i++) {
    const x = (i / (RAMP_STEPS - 1)) * (labs.length - 1);
    const k = Math.min(labs.length - 2, Math.floor(x));
    const f = x - k;
    const p = labs[k]!;
    const q = labs[k + 1]!;
    const rgb = oklabToLinear(
      p[0] + (q[0] - p[0]) * f,
      p[1] + (q[1] - p[1]) * f,
      p[2] + (q[2] - p[2]) * f
    );
    for (let c = 0; c < 3; c++) out[i * 3 + c] = clamp01(rgb[c]!);
  }
  return out;
}

/** 表の u（0..1）の位置の色を、out の offset から 3 つ書く。段の間は線形につなぐ */
export function sampleRamp(ramp: Float32Array, u: number, out: Float32Array, offset: number): void {
  const x = clamp01(u) * (RAMP_STEPS - 1);
  const k = Math.min(RAMP_STEPS - 2, Math.floor(x));
  const f = x - k;
  for (let c = 0; c < 3; c++) {
    const p = ramp[k * 3 + c]!;
    out[offset + c] = p + (ramp[k * 3 + 3 + c]! - p) * f;
  }
}
