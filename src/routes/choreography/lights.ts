import { linearToSrgb, srgbToLinear } from '~/lib/colorRamp';
import { DRONE_COUNT, FORMATIONS, formationColors } from '~/lib/formations';
import { makeGlowSprite, type Rgb } from '~/lib/glowSprite';
import { screenValue } from '~/routes/show/scene/glsl';
import type { EditableFormation } from '~/types/formations';
import { placementOf, shapeOf } from './motion';

/** 光の点の画像の 1 辺（px）。画面では 19px 以下で使うので、これで足りる */
const SPRITE = 32;
/** 色ごとに覚えておく画像の数。読み込んだファイルには任意の色が入り得るので、古い物から捨てる */
const MAX_SPRITES = 256;
/** 色をまとめる粗さ（0〜255 のうち）。見分けられない差の色で画像を増やさない */
const COLOR_STEP = 12;

const sprites = new Map<number, HTMLCanvasElement>();

/** 芯の直径 ÷ 画像の 1 辺（見た目） */
const CORE = 0.31;
/** にじみの濃さ（見た目）。これより濃いと、間隔の狭い線（心臓・立方体）が点の列ではなく太い管に見える */
const HALO = 0.34;

/** 1 色ぶんの光の画像。色のにじみに、白へ寄せた明るい芯を重ねる。芯の色の式は観賞ページの灯と同じ */
function spriteOf(rgb: Rgb): HTMLCanvasElement {
  const snap = (v: number) => Math.min(255, Math.round(v / COLOR_STEP) * COLOR_STEP);
  const color: Rgb = [snap(rgb[0]), snap(rgb[1]), snap(rgb[2])];
  const key = (color[0] << 16) | (color[1] << 8) | color[2];
  const known = sprites.get(key);
  if (known) return known;
  if (sprites.size >= MAX_SPRITES) {
    const oldest = sprites.keys().next().value;
    if (oldest !== undefined) sprites.delete(oldest);
  }
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = SPRITE;
  const ctx = sprite.getContext('2d');
  if (ctx) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = HALO;
    ctx.drawImage(makeGlowSprite(SPRITE, color), 0, 0);
    // 暗くした機体（熊の頭の中など）は、芯も暗く、色のまま
    const light = color.map((v) => srgbToLinear(v / 255));
    const level = Math.max(...light);
    const hot = light.map((v) => 255 * screenValue(1.25 * (v + (level - v) * 0.3 * level)));
    const [r, g, b] = hot as [number, number, number];
    const core = SPRITE * CORE;
    ctx.globalAlpha = 1;
    const at = (SPRITE - core) / 2;
    ctx.drawImage(makeGlowSprite(SPRITE, [r, g, b]), at, at, core, core);
  }
  sprites.set(key, sprite);
  return sprite;
}

/** 線形の RGB → 画面の値（0〜255） */
const toScreen = (r: number, g: number, b: number): Rgb => [
  linearToSrgb(r) * 255,
  linearToSrgb(g) * 255,
  linearToSrgb(b) * 255,
];

/** 点 i にいちばん近い点の番号 */
function nearest(points: Float32Array, i: number, among: Float32Array): number {
  let best = 0;
  let near = Infinity;
  for (let j = 0; j * 3 < among.length; j++) {
    const dx = points[i * 3]! - among[j * 3]!;
    const dy = points[i * 3 + 1]! - among[j * 3 + 1]!;
    const dz = points[i * 3 + 2]! - among[j * 3 + 2]!;
    const d = dx * dx + dy * dy + dz * dz;
    if (d < near) {
      near = d;
      best = j;
    }
  }
  return best;
}

export interface Lights {
  /** 光っている機体ごとの画像。出番のない機体の分は無い */
  readonly sprites: readonly HTMLCanvasElement[];
  /** 同じ並びの、光の量（線形の RGB）。海の映り込みに使う */
  readonly colors: Float32Array;
  /** 編隊の平均の色の、大きくぼけた光。もやに散った分として編隊の後ろに薄く敷く */
  readonly haze: HTMLCanvasElement;
}

const cache = new WeakMap<EditableFormation, Lights>();

/** 演目の光。割り当ては観賞ページと同じ。演目は書き換えずに作り直す（store.ts）ので、同じ演目なら 1 回だけ計算する */
export function lightsOf(f: EditableFormation): Lights {
  const known = cache.get(f);
  if (known) return known;
  const all = new Float32Array(DRONE_COUNT * 3);
  const index = FORMATIONS.findIndex((b) => b.id === f.typeId);
  formationColors(index, f.paletteOverride ?? 'formation', all);
  const { count } = placementOf(f);
  const { points } = shapeOf(f.typeId, count);
  const full = shapeOf(f.typeId, DRONE_COUNT).points;
  const colors = new Float32Array(count * 3);
  const images: HTMLCanvasElement[] = [];
  const mean = [0, 0, 0] as [number, number, number];
  for (let i = 0; i < count; i++) {
    // 機数を減らした形は番号の並びが違うので、全機で作った形の、いちばん近い位置の色を使う
    const k = count === DRONE_COUNT ? i : nearest(points, i, full);
    const [r, g, b] = [all[k * 3]!, all[k * 3 + 1]!, all[k * 3 + 2]!];
    colors.set([r, g, b], i * 3);
    images.push(spriteOf(toScreen(r, g, b)));
    mean[0] += r / count;
    mean[1] += g / count;
    mean[2] += b / count;
  }
  const lights = { sprites: images, colors, haze: makeGlowSprite(128, toScreen(...mean)) };
  cache.set(f, lights);
  return lights;
}
