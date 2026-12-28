import { prng } from '~/lib/prng';
import { makeCity } from '~/routes/show/scene/city';
import {
  bakeFacades,
  CELL,
  COLUMN_M,
  FACADE_H,
  FACADE_W,
  FLOOR_M,
  PANEL_COLUMNS,
  PANEL_FLOORS,
} from '~/routes/show/scene/facade';
import { screenValue } from '~/routes/show/scene/glsl';
import { type Box, dimmed, type Light, polar, type Ridge } from '~/routes/show/scene/layout';
import { HAZE_M } from '~/routes/show/scene/optics';
import { type Rgb, skyColor } from '~/routes/show/scene/sky';
import { makeStars } from '~/routes/show/scene/stars';
import { toneTable } from './tone';

/**
 * プレビューの舞台：夜空・対岸の街・つり橋・海。空の色・建物・灯・星の置き場所は、観賞ページの計算
 * （routes/show/scene の、three に依存しない部分）をそのまま使うので、同じ場所に見える。
 * 背景は大きさが変わったときに 1 回だけ canvas へ焼き、毎フレームは横にずらして貼るだけにする。
 *
 * カメラは観客席（+z 側）の目の高さから -z を見る。上を向く代わりに画面の中心を上へずらすので、
 * 水平線はいつも同じ高さにあり、塔や編隊の縦の線も傾かない。
 */

const RAD = Math.PI / 180;

/** 目の高さ（m）。観賞ページの既定のカメラとほぼ同じ */
export const EYE_M = 6;
/** 縦の画角（度）。観賞ページと同じ */
const FOV_DEG = 45;
/** 画面の上端から水平線までの割合（見た目） */
const HORIZON = 0.76;
/** 編隊のまわりを左右に振る角度（ラジアン）と、1 往復の時間（秒）。奥行きが分かる最小限の動き（見た目） */
export const SWAY_RAD = 18 * RAD;
export const SWAY_S = 48;

export interface View {
  /** 画面の大きさ（CSS の px） */
  readonly w: number;
  readonly h: number;
  /** 距離 1m の所で 1m が何 px か */
  readonly focal: number;
  /** 水平線の高さ（上から px） */
  readonly horizon: number;
}

export function viewOf(w: number, h: number): View {
  return { w, h, focal: h / 2 / Math.tan((FOV_DEG / 2) * RAD), horizon: Math.round(h * HORIZON) };
}

/** 編隊が画面に収まる、中心の軸までの距離（m）。水平線から上の 7% と、左右の 6% ずつを余白に残す */
export function fitDistance(v: View, at: { top: number; radius: number }): number {
  const up = (v.focal * (at.top - EYE_M)) / (v.horizon * 0.93);
  const side = (v.focal * at.radius) / (v.w * 0.44);
  return Math.max(up, side) + at.radius;
}

/** 背景を焼くときの、カメラから編隊の中心までの距離（m）。観賞ページの既定と同じ */
const CAMERA_M = 320;
/** 深い水の中から返る光（線形の RGB）。観賞ページの海と同じ値 */
const DEEP: Rgb = [0.0013, 0.0023, 0.0035];
/** 窓明かりの明るさ。観賞ページの夜と同じ値 */
const WINDOWS = 0.5;
/** 海に映る岸の灯の明るさの倍率（見た目）。観賞ページの夜の絵と、水平線の下の明るさの平均がそろう値 */
const SHORE_POWER = 40;

const css = (c: Rgb) => `rgb(${c.map((v) => Math.round(255 * screenValue(v))).join(', ')})`;

/** 背景に描くための canvas と、場所の換算 */
interface Painter {
  readonly ctx: CanvasRenderingContext2D;
  readonly v: View;
  /** 正面（-z）の横の位置と、背景の幅（CSS の px） */
  readonly center: number;
  readonly width: number;
}

/**
 * 海の上の場所 → 背景の横の位置（px）・方位（度）・距離（m）・そこでの 1m の px。
 * 横は方位に比例させる。見る向きを振るときに、ずらして貼るだけで済む
 */
function locate({ v, center }: Painter, { x, z }: { x: number; z: number }) {
  const turn = Math.atan2(x, CAMERA_M - z);
  const far = Math.hypot(x, CAMERA_M - z);
  return { x: center + turn * v.focal, azimuth: turn / RAD, far, m: v.focal / far };
}

/** もやを通した色。遠いほど、その方角の地平の空の色に近づく */
function hazed(c: Rgb, { azimuth, far }: { azimuth: number; far: number }): Rgb {
  const air = Math.exp(-far / HAZE_M);
  const sky = skyColor('night', azimuth, 0);
  return [0, 1, 2].map((i) => c[i]! * air + sky[i]! * (1 - air)) as unknown as Rgb;
}

/** 夜空の明るさは高くても 0.04 */
const darkTone = toneTable(0.08);
/** 画面の 1 段ぶんの、でたらめな散らし。暗い色の境目が段に見えないようにする。画素ごとに引くので表にしておく */
const DITHER = 65536;

/** 空と海を 1 画素ずつ塗る */
function* paintSkyAndSea({ ctx, v, center }: Painter, scale: number): Generator<undefined, void> {
  const { width, height } = ctx.canvas;
  const image = ctx.createImageData(width, height);
  const out = image.data;
  const rand = prng(20261224);
  const noise = Float32Array.from({ length: DITHER }, () => rand() - 0.5);
  // 夜の空は、方位では街明かりの山が 1 つあるだけ。正面と真後ろの 2 色を、方位ごとの割合で混ぜれば求まる
  const [front, back] = [skyColor('night', 0, 0)[0], skyColor('night', 180, 0)[0]];
  const city = Float32Array.from({ length: width }, (_, x) => {
    const azimuth = (x / scale - center) / v.focal / RAD;
    return (skyColor('night', azimuth, 0)[0] - back) / (front - back);
  });
  for (let y = 0; y < height; y++) {
    const el = Math.atan(((y + 0.5) / scale - v.horizon) / v.focal) / RAD;
    const sea = el > 0;
    // 海は、波で少し高い空を映す。浅い角度ほどよく反射する（Schlick の近似、水の正面の反射率 0.02）
    const from = sea ? Math.hypot(el, 7) : -el;
    const facing = Math.hypot(Math.sin(el * RAD), 0.05);
    const shine = sea ? 0.02 + 0.98 * (1 - facing) ** 5 : 1;
    const near = skyColor('night', 0, from);
    const away = skyColor('night', 180, from);
    const base = away.map((sky, c) => sky * shine + (sea ? DEEP[c]! * (1 - shine) : 0));
    const gain = near.map((sky, c) => (sky - away[c]!) * shine);
    const [r0, g0, b0] = base as [number, number, number];
    const [r1, g1, b1] = gain as [number, number, number];
    const start = Math.floor(rand() * DITHER);
    for (let x = 0, o = y * width * 4; x < width; x++, o += 4) {
      const k = city[x]!;
      const n = noise[(start + x) % DITHER]!;
      out[o] = darkTone(r0 + r1 * k) + n;
      out[o + 1] = darkTone(g0 + g1 * k) + n;
      out[o + 2] = darkTone(b0 + b1 * k) + n;
      out[o + 3] = 255;
    }
    if (y % 8 === 7) yield;
  }
  ctx.putImageData(image, 0, 0);
}

/** 光を足す。画面で 1px より小さい光は、広げた面積の分だけ暗くする（遠い灯が実際より明るく見えるのを防ぐ） */
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, light: Rgb) {
  const wide = Math.max(size, 1);
  ctx.fillStyle = css(dimmed(light, (size / wide) ** 2));
  ctx.fillRect(x - wide / 2, y - wide / 2, wide, wide);
}

function paintStars({ ctx, v, center, width }: Painter) {
  const { directions, colors } = makeStars();
  ctx.globalCompositeOperation = 'lighter';
  for (let o = 0; o < directions.length; o += 3) {
    const [x, y, z] = [directions[o]!, directions[o + 1]!, directions[o + 2]!];
    const px = center + Math.atan2(x, -z) * v.focal;
    const py = v.horizon - (y / Math.hypot(x, z)) * v.focal;
    if (px < 0 || px > width || py < 0) continue;
    const light: Rgb = [colors[o]!, colors[o + 1]!, colors[o + 2]!];
    // 明るい星ほど少し大きく、背景の空が明るいほど見えにくくする。値は観賞ページの星と同じ
    const size = (0.0015 + 0.0014 * Math.sqrt(Math.max(...light))) * v.focal;
    const sky = skyColor('night', (px - center) / v.focal / RAD, Math.asin(y) / RAD)[1];
    dot(ctx, px, py, size, dimmed(light, 1 / (1 + (sky / 0.016) ** 2)));
  }
  ctx.globalCompositeOperation = 'source-over';
}

/** 壁や山肌に届く空の光。観客席を向く面は、街と反対の側の空（仰角 30 度）を受ける */
const AMBIENT = skyColor('night', 180, 30);

function paintRidge(p: Painter, ridge: Ridge) {
  const { ctx, v } = p;
  const at = ridge.points.map(([azimuth, height]) => ({
    ...locate(p, polar(azimuth, ridge.radius)),
    height,
  }));
  const [from, to] = [at[0]!.x, at[at.length - 1]!.x];
  const paint = ctx.createLinearGradient(from, 0, to, 0);
  ctx.beginPath();
  ctx.moveTo(from, v.horizon + 1);
  for (const q of at) {
    ctx.lineTo(q.x, v.horizon - (q.height - EYE_M) * q.m);
    paint.addColorStop(
      Math.max(0, Math.min(1, (q.x - from) / (to - from))),
      css(hazed(dimmed(AMBIENT, ridge.wall), q))
    );
  }
  ctx.lineTo(to, v.horizon + 1);
  ctx.fillStyle = paint;
  ctx.fill();
}

/** 窓明かりの画像。観賞ページが建物の壁に貼る物を、画面の値に直した物 */
function makeWindows(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = FACADE_W;
  canvas.height = FACADE_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(FACADE_W, FACADE_H);
  bakeFacades().forEach((v, i) => {
    image.data[i] = i % 4 === 3 ? 255 : 255 * screenValue((v / 255) * WINDOWS);
  });
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** 建物・橋の箱を 1 つ描く。こちらを向いた面だけを、壁の色と窓明かりで塗る */
function paintBox(p: Painter, b: Box, windows: HTMLCanvasElement, rand: () => number) {
  const { ctx, v } = p;
  const [cos, sin] = [Math.cos(b.yaw), Math.sin(b.yaw)];
  const ring = (
    [
      [-0.5, 0.5],
      [0.5, 0.5],
      [0.5, -0.5],
      [-0.5, -0.5],
    ] as const
  ).map(([across, deep]) => {
    const [x, z] = [across * b.w, deep * b.d];
    return locate(p, { x: b.x + x * cos + z * sin, z: b.z - x * sin + z * cos });
  });
  // 窓の画像の、どの列と階から貼るか
  const [column, floor] = [rand(), rand()];
  for (let i = 0; i < 4; i++) {
    const [left, right] = [ring[i]!, ring[(i + 1) % 4]!];
    // 角は外から見て左から右へ並べてあるので、逆になる面は裏側
    if (right.x <= left.x || right.x < 0 || left.x > p.width) continue;
    const m = (left.m + right.m) / 2;
    const top = v.horizon - (b.y + b.h - EYE_M) * m;
    const tall = b.h * m;
    // 側面を暗くして、箱の角を見せる（見た目）
    const shade = i % 2 === 0 ? 1 : 0.62;
    const wall = [0, 1, 2].map((c) => (b.emit[c]! + AMBIENT[c]! * b.wall) * shade);
    ctx.fillStyle = css(hazed(wall as unknown as Rgb, left));
    ctx.fillRect(left.x, top, right.x - left.x, tall);
    if (b.panel === null) continue;
    const wide = i % 2 === 0 ? b.w : b.d;
    const columns = Math.min(PANEL_COLUMNS, Math.max(1, Math.round(wide / COLUMN_M)));
    const floors = Math.min(PANEL_FLOORS, Math.max(1, Math.round(b.h / FLOOR_M)));
    ctx.globalCompositeOperation = 'lighter';
    // 明るさの割合を、画面の値の割合に直す（sRGB の指数の近似）
    ctx.globalAlpha = Math.min(1, b.glow * Math.exp(-left.far / HAZE_M)) ** (1 / 2.2);
    ctx.drawImage(
      windows,
      (b.panel * PANEL_COLUMNS + Math.floor(column * (PANEL_COLUMNS - columns))) * CELL,
      Math.floor(floor * (PANEL_FLOORS - floors)) * CELL,
      columns * CELL,
      floors * CELL,
      left.x,
      top,
      right.x - left.x,
      tall
    );
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}

/** 海に映る岸の灯。位置は CSS の px */
export interface ShoreLight {
  /** 背景の左端から */
  readonly x: number;
  /** 波の無い海なら映る所。水平線から下へ */
  readonly below: number;
  /** 灯までの距離（m） */
  readonly far: number;
  /** 明るさ（線形の RGB）× 画面での広さ（px²） */
  readonly color: Rgb;
}

/** 灯を描き、海に映る分を返す。明滅する灯は、平均の明るさで描く */
function paintLight(p: Painter, l: Light): ShoreLight[] {
  const q = locate(p, l);
  if (q.x < 0 || q.x > p.width) return [];
  const light = dimmed(l.color, (l.blink > 0 ? 0.5 : 1) * Math.exp(-q.far / HAZE_M));
  dot(p.ctx, q.x, p.v.horizon - (l.y - EYE_M) * q.m, l.size * q.m, light);
  if (l.streak === 0) return [];
  const color = dimmed(light, l.streak * SHORE_POWER * (l.size * q.m) ** 2);
  return [{ x: q.x, below: (l.y + EYE_M) * q.m, far: q.far, color }];
}

export interface Backdrop {
  readonly canvas: HTMLCanvasElement;
  /** canvas の 1 画素あたりの倍率 */
  readonly scale: number;
  /** 正面（-z）の横の位置（CSS の px）。背景の幅はこの 2 倍 */
  readonly center: number;
  /** 海に映す灯。波で揺れるので、背景には焼かない（sea.ts） */
  readonly lights: readonly ShoreLight[];
}

/** 背景の画素数の上限。これより大きくなる画面では、粗く焼いて伸ばす */
const MAX_PIXELS = 2_000_000;

/**
 * 背景を焼く。続けて塗ると画面が止まるので、少し進むごとに譲る（drawFrame.ts の stageSteps）。
 * 2D の canvas が使えなければ null
 */
export function* paintBackdrop(v: View, dpr: number): Generator<undefined, Backdrop | null> {
  const center = v.w / 2 + v.focal * SWAY_RAD + 8;
  const width = center * 2;
  const scale = Math.min(dpr, Math.sqrt(MAX_PIXELS / (width * v.h)));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(v.h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const p: Painter = { ctx, v, center, width };
  yield* paintSkyAndSea(p, scale);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  // 小さく縮めて貼る窓が、まばらな点に化けないように
  ctx.imageSmoothingQuality = 'medium';
  paintStars(p);
  yield;

  // 編隊の中心から遠い順に、上から塗る。船は動くので描かない
  const city = makeCity();
  yield;
  const windows = makeWindows();
  yield;
  const rand = prng(77);
  const far = (b: Box) => Math.hypot(b.x, b.z);
  const things = [
    ...city.ridges.map((r) => ({ at: r.radius, paint: () => paintRidge(p, r) })),
    ...city.boxes
      .filter((b) => b.route === 0)
      .map((b) => ({ at: far(b), paint: () => paintBox(p, b, windows, rand) })),
  ].sort((a, b) => b.at - a.at);
  for (const { paint } of things) {
    paint();
    yield;
  }
  ctx.globalCompositeOperation = 'lighter';
  const lights = city.lights.filter((l) => l.route === 0).flatMap((l) => paintLight(p, l));
  return { canvas, scale, center, lights };
}
