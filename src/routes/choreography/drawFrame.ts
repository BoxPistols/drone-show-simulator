import { FORMATIONS } from '~/lib/formations';
import type { EditableFormation } from '~/types/formations';
import { lightsOf } from './lights';
import { clamp } from './limits';
import { momentAt, PAD_POINTS, placementOf, positionsOf, routeOf } from './motion';
import {
  EYE_M,
  fitDistance,
  paintBackdrop,
  SWAY_RAD,
  SWAY_S,
  viewOf,
  type Backdrop,
  type View,
} from './scene2d';
import { makeSea, type Sea } from './sea';
import { makeEditable } from './store';

/** 光の直径（m）と、画面での大きさの範囲（px）。灯そのものより大きいのは、にじみの分（見た目） */
const LAMP_M = 5.4;
const LAMP_MIN_PX = 6;
const LAMP_MAX_PX = 19;
/** 移っている間に灯を落とす割合。形になった所が際立つように、観賞ページと同じく移動中は暗くする（見た目） */
const TRAVEL_DIM = 0.55;
/** もやに散った光の濃さ（見た目） */
const HAZE = 0.05;
/** 移り変わりの途中でも、これより低くは描かない（m）。弾む曲線は行きすぎるので、海に潜って見えることがある */
const FLOOR_M = 1;
/** 海に映すときの、1 機の光の広さ（m²）。画面の白より明るい灯の分を含む（見た目） */
const MIRROR_M2 = 4.3;

/** ある大きさの canvas に描くための道具。大きさが変わったときだけ作り直す */
export interface Stage {
  readonly view: View;
  readonly dpr: number;
  /** 既定の 9 演目がどれも収まる距離（m）。これより近づかないので、広がりのつまみの効きが大きさで見える */
  readonly distance: number;
  /** 2D の canvas が使えなければ null */
  readonly backdrop: Backdrop | null;
  readonly water: Water | null;
}

/** 海の映り込みの計算と、それを貼るための小さな canvas */
interface Water {
  readonly sea: Sea;
  readonly image: ImageData;
  readonly ctx: CanvasRenderingContext2D;
}

function makeWater(view: View, { lights, center }: Backdrop): Water | null {
  const sea = makeSea(view, lights, center * 2);
  const canvas = document.createElement('canvas');
  canvas.width = sea.cols;
  canvas.height = sea.rows;
  const ctx = canvas.getContext('2d');
  return ctx && { sea, image: new ImageData(sea.pixels, sea.cols, sea.rows), ctx };
}

/**
 * 舞台を少しずつ作る。最後まで続けて進めると、その間は画面が止まる（GPU の無い環境で 0.1〜0.3 秒）ので、
 * 呼ぶ側が時間を区切って進める（Preview.tsx）。
 * @param w,h 大きさ（CSS の px）
 */
export function* stageSteps(w: number, h: number, dpr: number): Generator<undefined, Stage> {
  const view = viewOf(w, h);
  const backdrop = yield* paintBackdrop(view, dpr);
  yield;
  let distance = 0;
  for (const f of FORMATIONS) {
    distance = Math.max(distance, fitDistance(view, placementOf(makeEditable(f, f.id))));
    yield;
  }
  return { view, dpr, distance, backdrop, water: backdrop && makeWater(view, backdrop) };
}

/**
 * time 秒の様子を 1 枚描く。
 * @param still 動きを減らす設定。見る向きを左右へ振らず、海の波も止める（観賞ページと同じ）
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  { view: v, dpr, distance: usual, backdrop, water }: Stage,
  formations: readonly EditableFormation[],
  starts: readonly number[],
  time: number,
  still: boolean
): void {
  const { index, next, progress, mix } = momentAt(formations, starts, time);
  const from = formations[index]!;
  const to = formations[next]!;
  // 行き先は、演目が始まった所で計算しておく。移り始めの 1 コマが遅れないように
  const route = from === to ? null : routeOf(from, to);
  const moving = mix !== 0 && route !== null;
  const a = positionsOf(from);
  const b = positionsOf(to);
  const placeA = placementOf(from);
  const placeB = placementOf(to);
  const lightsA = lightsOf(from);
  const lightsB = lightsOf(to);
  /** 次の演目の割合。色・距離・もやに使う（弾む曲線でも 0〜1 に収める） */
  const share = moving ? clamp(mix, 0, 1) : 0;
  /** 灯の明るさ。動き始めと着く前の 2 割ほどの時間で変える */
  const power = moving ? 1 - TRAVEL_DIM * Math.min(1, 6 * progress * (1 - progress)) : 1;
  const distance = Math.max(
    usual,
    fitDistance(v, placeA) * (1 - share) + fitDistance(v, placeB) * share
  );
  const turn = still ? 0 : SWAY_RAD * Math.sin((time / SWAY_S) * Math.PI * 2);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const cx = v.w / 2;
  /** 背景の 1px あたりの画素 */
  const grain = backdrop?.scale ?? 1;
  /**
   * 背景の左端から、画面の左端まで（px）。背景の画素の境目にそろえる。
   * 半端にずらすと、貼るたびに隣の画素と混ぜる計算が要り、1 画素の窓明かりもぼける
   */
  const left = Math.round(((backdrop?.center ?? cx) - cx - turn * v.focal) * grain) / grain;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  if (backdrop) {
    ctx.drawImage(backdrop.canvas, left * grain, 0, v.w * grain, v.h * grain, 0, 0, v.w, v.h);
  } else {
    ctx.clearRect(0, 0, v.w, v.h);
  }

  ctx.globalCompositeOperation = 'lighter';
  // 広い所に薄く敷くだけなので、伸ばすときに隣と混ぜなくても絵は変わらない。塗る時間は短くなる
  ctx.imageSmoothingEnabled = false;
  for (const [place, haze, weight] of [
    [placeA, lightsA.haze, 1 - share],
    [placeB, lightsB.haze, share],
  ] as const) {
    if (weight === 0) continue;
    const m = v.focal / distance;
    const wide = (place.width + 60) * 1.6 * m;
    const tall = (place.top - place.bottom + 60) * 1.6 * m;
    const middle = v.horizon - ((place.top + place.bottom) / 2 - EYE_M) * m;
    ctx.globalAlpha = HAZE * weight * power;
    ctx.drawImage(haze, cx - wide / 2, middle - tall / 2, wide, tall);
  }
  ctx.imageSmoothingEnabled = true;

  const seaAt = water ? water.sea.begin(left) : 0;

  const n = moving ? route.length : placeA.count;
  for (let i = 0; i < n; i++) {
    /** 行き先の点の番号。止まっている間は使わない */
    const j = moving ? route[i]! : i;
    // 前と次の色を重ねて入れ替える。発着場にいる側は点けない
    const lightA = i < placeA.count ? (1 - share) * power : 0;
    const lightB = moving && j < placeB.count ? share * power : 0;
    if (lightA + lightB < 0.01) continue;
    const p = i < placeA.count ? a : PAD_POINTS;
    const q = !moving ? p : j < placeB.count ? b : PAD_POINTS;
    const o = i * 3;
    const e = j * 3;
    const x = p[o]! + (q[e]! - p[o]!) * mix;
    const y = Math.max(FLOOR_M, p[o + 1]! + (q[e + 1]! - p[o + 1]!) * mix);
    const z = p[o + 2]! + (q[e + 2]! - p[o + 2]!) * mix;
    const depth = distance - (x * sin + z * cos);
    if (depth < 20) continue;
    const m = v.focal / depth;
    const sx = cx + (x * cos - z * sin) * m;
    const sy = v.horizon - (y - EYE_M) * m;
    /** 波の無い海なら映る所（水平線から下へ px） */
    const below = (y + EYE_M) * m;
    const size = clamp(LAMP_M * m, LAMP_MIN_PX, LAMP_MAX_PX);
    if (lightA > 0) {
      ctx.globalAlpha = lightA;
      ctx.drawImage(lightsA.sprites[i]!, sx - size / 2, sy - size / 2, size, size);
      water?.sea.add(sx, below, lightsA.colors, o, lightA * MIRROR_M2 * m * m);
    }
    if (lightB > 0) {
      ctx.globalAlpha = lightB;
      ctx.drawImage(lightsB.sprites[j]!, sx - size / 2, sy - size / 2, size, size);
      water?.sea.add(sx, below, lightsB.colors, e, lightB * MIRROR_M2 * m * m);
    }
  }

  if (water) {
    const { sea, image, ctx: small } = water;
    sea.render(still ? 0 : time, distance);
    small.putImageData(image, 0, 0);
    ctx.globalAlpha = 1;
    const { x, y } = sea.cell;
    ctx.drawImage(small.canvas, seaAt, v.horizon, sea.cols * x, sea.rows * y);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
