import { ROUTES } from './harbor';
import { SKY_H } from './sky';

/** 層をまたいで共用する、空・もや・波・船の式（GLSL）。同じ量を別々の式で書いて食い違うのを防ぐ */

/** もやで光が 1/e になる距離（m）。冬の澄んだ晩のつもり（見た目） */
export const HAZE_M = 15000;

/** 空の表（sky.ts）を引く。空・海の映り込み・街のかすみが同じ関数を使う */
export const SKY_LOOKUP = /* glsl */ `
uniform highp sampler2D tSky;
/** 向き d（長さ 1）の空の色。地平より下は地平の色。1e-6 は、真上で方位が決まらなくなるのを避ける分 */
vec3 skyAt(vec3 d) {
  float high = sqrt(clamp(d.y, 0.0, 1.0)) * ${(SKY_H - 1).toFixed(1)} + 0.5;
  return texture2D(tSky, vec2(atan(d.x, 1e-6 - d.z) * 0.15915494 + 0.5, high / ${SKY_H.toFixed(1)})).rgb;
}
`;

/**
 * 重ねる 3 つの波。画像（waves.ts）1 枚を敷く長さ m と、傾きの標準偏差。
 * CALM は画像に描かない細かい波の傾き。合計の標準偏差 0.037 は、Cox-Munk（1954）の海面の傾きの式で
 * 風がほとんど無いとき（1 方向あたり 0.039）に合わせた
 */
export const WAVE_LAYERS = /* glsl */ `
uniform float uWaves; // 重ねる波の数。0 なら平らな海
uniform float uPixel; // 1 画素が見込む角度（ラジアン）
const vec3 WAVE_SIZE = vec3(31.0, 7.3, 173.0);
const vec3 WAVE_TILT = vec3(0.019, 0.026, 0.011);
const float CALM = 0.014;
/** 1 画素が奥行きの方向に覆う長さ foot (m) のとき、それぞれの波を絵として描く割合。残りは粗さに回す */
vec3 waveKeep(float foot) {
  if (uWaves < 0.5) return vec3(0.0);
  // 画像 1 枚におよそ 11 個の波が並ぶ。1 つの波が 2.5 画素より細かくなる辺りで消していく
  vec3 k = foot * 22.0 / WAVE_SIZE;
  vec3 keep = exp(-k * k);
  if (uWaves < 2.5) keep.z = 0.0;
  return keep;
}
/** 絵として描かなかった波の、傾きの分散 */
float roughness(vec3 keep) {
  return CALM * CALM + dot(WAVE_TILT * WAVE_TILT, 1.0 - keep * keep);
}
`;

/** 船の動き。端まで進んだら反対の端に戻る。戻るところは見えないよう、両端で灯を消しておく */
export const SHIP_DRIFT = /* glsl */ `
uniform vec4 uRoutes[${ROUTES.length}]; // 進む向きの x と z、速さ m/s、行き来する長さ m
uniform float uTime; // 秒
/** xy = 位置のずれ（x, z）、z = 見える割合。航路 0 は動かない物 */
vec3 shipDrift(float route) {
  if (route < 0.5) return vec3(0.0, 0.0, 1.0);
  vec4 r = uRoutes[int(route + 0.5) - 1];
  float s = fract(uTime * r.z / r.w + 0.5) - 0.5;
  return vec3(r.xy * s * r.w, smoothstep(0.5, 0.46, abs(s)));
}
`;
