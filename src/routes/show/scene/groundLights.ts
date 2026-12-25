import { prng } from '~/lib/prng';
import type { Rgb } from './sky';

/**
 * 高い所から見下ろしたときの、街の灯の敷物（起動時に 1 回だけ作る）。端と端がつながる正方形の画像で、
 * 岸より奥の地面に繰り返して敷く。低い目の高さでは建物の足元に隠れ、カメラを上げると通りの列が見えてくる
 */

/** 画像の 1 辺（画素）と、それが表す長さ（m）。1 画素が約 1.9m */
export const GROUND_SIZE = 256;
export const GROUND_M = 480;

/** 街灯の間隔（画素）。約 36m */
const LAMP_PITCH = 19;

const SOFT: Rgb = [1, 0.8, 0.55];
const WARM: Rgb = [1, 0.62, 0.3];
const COOL: Rgb = [0.84, 0.93, 1];

/** 灯の画像の平均の明るさ（線形 RGB）。並びが見分けられない低い視点では、地面にこの明るさを一様に足す */
export function averageLight(image: Uint8Array): Rgb {
  const sum: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < image.length; i++) if (i % 4 < 3) sum[i % 4]! += image[i]!;
  const scale = 1 / (255 * (image.length / 4));
  return [sum[0] * scale, sum[1] * scale, sum[2] * scale];
}

export function bakeGroundLights(): Uint8Array<ArrayBuffer> {
  const rand = prng(480);
  const light = new Float32Array(GROUND_SIZE * GROUND_SIZE * 3);
  /** (x, y) の画素を中心に、半径 r 画素ほどの丸い灯を足す。端からはみ出した分は反対側に回す */
  const lamp = (x: number, y: number, r: number, c: Rgb, k: number) => {
    const reach = Math.ceil(r * 2);
    for (let j = -reach; j <= reach; j++) {
      for (let i = -reach; i <= reach; i++) {
        const w = k * Math.exp(-(i * i + j * j) / (r * r));
        const px = (Math.round(x) + i + GROUND_SIZE) % GROUND_SIZE;
        const py = (Math.round(y) + j + GROUND_SIZE) % GROUND_SIZE;
        const o = (py * GROUND_SIZE + px) * 3;
        for (let ch = 0; ch < 3; ch++) light[o + ch]! += c[ch]! * w;
      }
    }
  };
  // 通り：[位置, 街灯の明るさ, 色]。広い通りを明るく、路地を暗くする
  const streets = (total: number) => {
    const list: [at: number, gain: number, color: Rgb][] = [];
    for (let at = 6 + rand() * 8; at < total - 8; at += 24 + rand() * 24) {
      const main = rand() < 0.3;
      list.push([at, main ? 1 : 0.34, main ? SOFT : rand() < 0.6 ? WARM : COOL]);
    }
    return list;
  };
  for (const [axis, list] of [streets(GROUND_SIZE), streets(GROUND_SIZE)].entries()) {
    for (const [at, gain, color] of list) {
      const shift = rand() * LAMP_PITCH;
      for (let s = shift; s < GROUND_SIZE; s += LAMP_PITCH + (rand() - 0.5) * 3) {
        const [x, y] = axis === 0 ? [at, s] : [s, at];
        lamp(x, y, gain > 0.5 ? 1.3 : 0.9, color, gain * (0.8 + 0.4 * rand()));
      }
    }
  }
  // 建物の屋上・駐車場・窓からもれる灯
  for (let i = 0; i < 420; i++) {
    const tone = rand();
    const c = tone < 0.45 ? WARM : tone < 0.8 ? SOFT : COOL;
    lamp(rand() * GROUND_SIZE, rand() * GROUND_SIZE, 0.8, c, 0.1 + 0.4 * rand() ** 3);
  }
  const out = new Uint8Array(GROUND_SIZE * GROUND_SIZE * 4);
  for (let i = 0; i < GROUND_SIZE * GROUND_SIZE; i++) {
    for (let ch = 0; ch < 3; ch++) {
      out[i * 4 + ch] = Math.min(255, Math.round(light[i * 3 + ch]! * 255));
    }
    out[i * 4 + 3] = 255;
  }
  return out;
}
