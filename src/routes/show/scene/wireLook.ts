/**
 * 線の表示の色と、画面の乱れ（グリッチ）。白黒だけで描き、色は使わない。
 */
export const WIRE = {
  back: 0x0b0b0c,
  face: 0x101012,
  line: 0xf4f5f6,
  edge: 0x85878c,
  grid: 0x3a3b3e,
} as const;

/** 乱れが始まる強さと、消えていく速さ（毎秒）。0.4 秒ほどで収まる */
const START = 0.9;
const FADE = 2.2;
/** 続けて起こさない間（秒）。光の刺激にならないようにする */
const REST = 0.7;

export interface Glitch {
  readonly value: number;
  hit: () => void;
  /** dt 秒進める。まだ乱れていれば true */
  step: (dt: number) => boolean;
}

/** 視点が切り替わった合図。動きを減らす設定では起こさない */
export function createGlitch(on: boolean): Glitch {
  let value = 0;
  let rest = 0;
  return {
    get value() {
      return value;
    },
    hit() {
      if (!on || rest > 0) return;
      value = START;
      rest = REST;
    },
    step(dt) {
      const was = value > 0;
      value = Math.max(0, value - dt * FADE);
      rest = Math.max(0, rest - dt);
      return was;
    },
  };
}

export const GLITCH_VERTEX = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** 横の帯ごとのずれと、赤と青のずれ。uGlitch が 0 なら元の絵のまま */
export const GLITCH_FRAGMENT = /* glsl */ `
uniform sampler2D tFrame;
uniform float uGlitch;
varying vec2 vAt;
float noise(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}
void main() {
  float beat = floor(uGlitch * 6.0);
  float band = floor(vAt.y * 34.0);
  float slip = step(0.72, noise(vec2(band, beat))) * (noise(vec2(beat, band)) - 0.5) * 0.09 * uGlitch;
  vec2 p = vec2(vAt.x + slip, vAt.y);
  vec2 d = vec2(0.007 * uGlitch, 0.0);
  gl_FragColor = vec4(texture2D(tFrame, p + d).r, texture2D(tFrame, p).g, texture2D(tFrame, p - d).b, 1.0);
}
`;
