/**
 * 観賞ページの材料が共用する GLSL。
 *
 * どの材料も線形の明るさで計算し、最後に自分で画面の値（sRGB）へ直して書く。three の colorspace_fragment と
 * tonemapping_fragment は入れない。three は canvas へ描くときだけ sRGB に直し、render target（小窓）へは線形のまま
 * 書くので、three に任せると本体と小窓で光のふちの明るさが食い違う。
 */

/**
 * 線形の明るさ → 画面の値（sRGB）。
 * 0.6 以下はそのまま、それより上は 1 へなだらかに近づけ、重なった光が白い塊で切れるのを防ぐ（0.6 と 0.4 は見た目）。
 * sRGB の折れ線と指数は IEC 61966-2-1。
 *
 * 画面全体の画素で計算するので、指数とべき乗を軽い式で代える（screenValue の元の式とのずれは 1/255 の半分未満）：
 * 1 - exp(-t) は (1 + t/4 + (t/4)²/2) の -4 乗で、x の 1/2.4 乗は平方根 3 つの和で表す
 */
export const TO_SCREEN = /* glsl */ `
vec3 toScreen(vec3 c) {
  c = max(c, 0.0);
  vec3 o = max(c - 0.6, 0.0) / 1.6;
  o = 1.0 + o + 0.5 * o * o;
  o *= o;
  c = min(c, 0.6) + 0.4 - 0.4 / (o * o);
  vec3 a = sqrt(c);
  vec3 b = sqrt(a);
  return mix(c * 12.92, 0.55448 * a + 0.90007 * b - 0.4888 * sqrt(b) + 0.03445, step(0.0031308, c));
}
`;

/** TO_SCREEN の元の式を 1 色ぶん CPU で計算する。2D の canvas に描く画面（振付のプレビュー）が使う */
export function screenValue(light: number): number {
  const c = Math.max(light, 0);
  const v = Math.min(c, 0.6) + 0.4 * (1 - Math.exp(-Math.max(c - 0.6, 0) / 0.4));
  return v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
}

/**
 * 暗いグラデーションに段が出ないよう、画面の 1 段（1/255）の幅で乱す量。-0.5〜0.5 段。
 * 係数は Jorge Jimenez「Next Generation Post Processing in Call of Duty: Advanced Warfare」（2014）の
 * interleaved gradient noise
 */
export const DITHER = /* glsl */ `
float dither() {
  return (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;
