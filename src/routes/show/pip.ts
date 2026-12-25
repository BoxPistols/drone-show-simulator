/**
 * 小窓（ピクチャー・イン・ピクチャー）で他の機体の目線を同時に見るための純粋なロジック。
 * 配置・上限・負荷に応じた間引きをここで決め、描画側（useDroneShow）と画面側（ShowPage）が同じ答えを使う。
 */

import { GAP_MS, LONGEST_FRAME_MS } from './hooks/resolution';

export const MAX_PIPS = 4;
/** 狭い画面（スマートフォン縦持ち）では 2 つまで */
export const MAX_PIPS_COMPACT = 2;
/** これ以下の画面の幅を「狭い」とみなす（px） */
export const COMPACT_MAX_WIDTH = 480;

export interface PipRect {
  /** 左上原点の CSS ピクセル */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 軽量モードでは小窓を使わない。追加の描画そのものが負荷になるため */
export function maxPipsFor({ lite, width }: { lite: boolean; width: number }): number {
  if (lite) return 0;
  return width <= COMPACT_MAX_WIDTH ? MAX_PIPS_COMPACT : MAX_PIPS;
}

/** 小窓を置ける範囲（左上原点の CSS ピクセル）。部品の寸法から components/hudLayout.ts が決める */
export interface PipArea {
  left: number;
  top: number;
  right: number;
  bottom: number;
  /** column = 右端に縦に並べる（横長の舞台） / row = 下端に横に並べる（縦長の舞台） */
  flow: 'column' | 'row';
}

/** 小窓の縦横比（幅 ÷ 高さ） */
const ASPECT = 16 / 9;
/** 小窓どうしのすき間（px） */
const GAP = 10;

/**
 * 小窓の位置。操作の部品にかからない範囲（area）に収め、入りきらなければ数を減らす
 * （返す配列が要求より短くなる）。並びは読む順（左上から右へ、次の行へ）。
 */
export function pipLayout({ count, area }: { count: number; area: PipArea }): PipRect[] {
  if (count <= 0) return [];
  return area.flow === 'column' ? columnLayout(area, count) : rowLayout(area, count);
}

/** 縦に並べるときの高さの上限と下限（px）。下限より小さいと機体の並びが読み取れない（見た目） */
const COLUMN_MAX_H = 135;
const COLUMN_MIN_H = 72;
/** 1 列だとこれより低くなるとき、2 列を試す（px、見た目）。細い縦の列より、少し大きい 2 列のほうが見やすい */
const SINGLE_COLUMN_MIN_H = 88;
/** 4 つを上限の大きさで縦に並べたときの、列の高さ（px） */
export const FULL_COLUMN_H = MAX_PIPS * COLUMN_MAX_H + (MAX_PIPS - 1) * GAP;

function columnLayout(area: PipArea, count: number): PipRect[] {
  const availW = area.right - area.left;
  const availH = area.bottom - area.top;
  for (let n = count; n >= 1; n--) {
    for (const cols of n === 1 ? [1] : [1, 2]) {
      const rows = Math.ceil(n / cols);
      const h = Math.floor(
        Math.min(
          COLUMN_MAX_H,
          (availH - (rows - 1) * GAP) / rows,
          (availW - (cols - 1) * GAP) / cols / ASPECT
        )
      );
      if (cols === 1 && n > 1 && h < SINGLE_COLUMN_MIN_H) continue;
      if (h < COLUMN_MIN_H) continue;
      const w = Math.floor(h * ASPECT);
      const x0 = area.right - cols * w - (cols - 1) * GAP;
      return Array.from({ length: n }, (_, k) => ({
        x: x0 + (k % cols) * (w + GAP),
        y: area.top + Math.floor(k / cols) * (h + GAP),
        w,
        h,
      }));
    }
  }
  return [];
}

/** 横に並べるときの幅の上限と下限（px、見た目） */
const ROW_MAX_W = 180;
const ROW_MIN_W = 120;

function rowLayout(area: PipArea, count: number): PipRect[] {
  const availW = area.right - area.left;
  for (let n = count; n >= 1; n--) {
    const w = Math.floor(Math.min(ROW_MAX_W, (availW - (n - 1) * GAP) / n));
    if (w < ROW_MIN_W) continue;
    const h = Math.round(w / ASPECT);
    const y = area.bottom - h;
    if (y < area.top) return [];
    const x0 = Math.round(area.left + (availW - n * w - (n - 1) * GAP) / 2);
    return Array.from({ length: n }, (_, k) => ({ x: x0 + k * (w + GAP), y, w, h }));
  }
  return [];
}

// ---------------------------------------------------------------------------
// 負荷に応じた間引き
// ---------------------------------------------------------------------------

/**
 * 小窓は本体より先に落とす。重いと判定するたびに一段ずつ:
 *   1. 小窓の更新を 2 フレームに 1 回 → 3 フレームに 1 回（本体は毎フレーム）
 *   2. 小窓を 1 つずつ減らす
 * 小窓が 0 になってから初めて、本体の解像度（resolution.ts）が下がり始める。
 */
export const PIP_MAX_INTERVAL = 3;

export interface PipLevel {
  /** 描画する小窓の数（要求数を超えない） */
  allowed: number;
  /** 何フレームに 1 回、各小窓を描き直すか */
  interval: number;
}

export function pipLevel(level: number, requested: number): PipLevel {
  const l = Math.max(0, Math.floor(level));
  const interval = Math.min(1 + l, PIP_MAX_INTERVAL);
  const drops = Math.max(0, l - (PIP_MAX_INTERVAL - 1));
  return { allowed: Math.max(0, requested - drops), interval };
}

/**
 * このフレームで描き直す小窓か。間引くときは小窓ごとにずらし、同じフレームに更新が集中しないようにする
 */
export function shouldUpdatePip(frame: number, slot: number, interval: number): boolean {
  if (interval <= 1) return true;
  return (frame + slot) % interval === 0;
}

export interface PipBudgetOptions {
  windowFrames?: number;
  /** 1 窓の長さの上限（ms）。遅い端末では、フレーム数がそろうのを待たずに判定する */
  windowMs?: number;
  warmupMs?: number;
  upgradeCooldownMs?: number;
  maxUpgrades?: number;
}

export interface PipBudget {
  readonly level: number;
  current(requested: number): PipLevel;
  /** 小窓をまだ減らせるか（0 になっていないか）。減らせない間は本体の解像度調整に任せる */
  canDegrade(requested: number): boolean;
  /** 描画したフレームの経過時間を渡す。段が変わったら新しい段を返す */
  push(dtMs: number, now: number, requested: number): PipLevel | null;
}

/** resolution.ts と同じ基準: 25fps を切れば常に遅い。それ以外は表示装置の間隔の 1.5 倍を超えたら遅い */
const ABSOLUTE_SLOW_MS = 40;
const MIN_SLOW_MS = 24;
const MIN_FAST_MS = 18;
/** 時間で区切った窓にも、最低これだけのフレームを入れる */
const MIN_WINDOW_FRAMES = 8;

export function createPipBudget(opts: PipBudgetOptions, startedAt: number): PipBudget {
  const windowFrames = opts.windowFrames ?? 60;
  const windowMs = opts.windowMs ?? 3000;
  const warmupMs = opts.warmupMs ?? 1500;
  const cooldown = opts.upgradeCooldownMs ?? 8000;
  const maxUpgrades = opts.maxUpgrades ?? 3;

  let level = 0;
  let acc = 0;
  let spent = 0;
  let n = 0;
  const samples = new Float64Array(windowFrames);
  // 表示装置のリフレッシュ間隔の推定（窓の速いほうから 10% の位置の最小値）。resolution.ts と同じ考え方
  let refreshMs = Infinity;
  let lastChange = startedAt;
  let upgradesLeft = maxUpgrades;

  const maxLevel = (requested: number) => PIP_MAX_INTERVAL - 1 + requested;

  return {
    get level() {
      return level;
    },
    current(requested) {
      return pipLevel(level, requested);
    },
    canDegrade(requested) {
      return requested > 0 && pipLevel(level, requested).allowed > 0;
    },
    push(dtMs, now, requested) {
      if (requested <= 0) return null;
      if (now - startedAt < warmupMs) return null;
      if (dtMs <= 0 || dtMs >= GAP_MS) return null;
      samples[n] = dtMs;
      acc += Math.min(dtMs, LONGEST_FRAME_MS);
      spent += dtMs;
      n++;
      const enough = n >= windowFrames || (spent >= windowMs && n >= MIN_WINDOW_FRAMES);
      if (!enough) return null;
      const avg = acc / n;
      const sorted = Array.from(samples.subarray(0, n)).sort((a, b) => a - b);
      const p10 = sorted[Math.floor(n * 0.1)]!;
      if (p10 >= 4 && p10 < refreshMs) refreshMs = p10;
      acc = 0;
      spent = 0;
      n = 0;
      const base = Number.isFinite(refreshMs) ? refreshMs : 1000 / 60;
      const slowMs = Math.max(base * 1.5, MIN_SLOW_MS);
      const fastMs = Math.max(base * 1.15, MIN_FAST_MS);

      // 小窓を閉じて要求が減ったら、段もその範囲に収める（戻すときに空振りの段を踏まないように）
      if (level > maxLevel(requested)) level = maxLevel(requested);

      if (avg > ABSOLUTE_SLOW_MS || avg > slowMs) {
        if (level >= maxLevel(requested)) return null;
        level = Math.min(maxLevel(requested), level + 1);
        lastChange = now;
        return pipLevel(level, requested);
      }
      if (avg < fastMs && level > 0 && upgradesLeft > 0 && now - lastChange > cooldown) {
        level--;
        upgradesLeft--;
        lastChange = now;
        return pipLevel(level, requested);
      }
      return null;
    },
  };
}
