/** タイムラインの目盛りと拍の計算（画面に依存しない） */

/** 目盛りの間隔の候補（秒） */
const TICK_STEPS = [5, 10, 15, 30, 60, 120, 300] as const;
/** 目盛りの文字どうしが重ならない間隔（px）。「00:00」を 12px で書いた幅 + 余白 */
const TICK_MIN_PX = 58;
/** 幅が分からないとき（最初の描画など）の間隔（秒） */
const TICK_DEFAULT_S = 30;

/** 目盛りの間隔（秒）。文字が重ならない範囲で最も細かい物 */
export function tickStep(pxPerSec: number): number {
  if (!(pxPerSec > 0)) return TICK_DEFAULT_S;
  return TICK_STEPS.find((s) => s * pxPerSec >= TICK_MIN_PX) ?? TICK_STEPS[TICK_STEPS.length - 1]!;
}

/** 拍の線どうしの最小の間隔（px）。これより詰まると、線ではなく灰色の面に見える */
const BEAT_MIN_PX = 6;
/** 1 画面に描く拍の線の上限 */
const BEAT_MAX_LINES = 2000;

export interface BeatLine {
  /** 時刻（秒） */
  t: number;
  /** 4 拍ごとの区切りか */
  bar: boolean;
}

/**
 * 拍の線の時刻。1 拍ずつでは詰まりすぎる縮尺では、4 拍・16 拍・64 拍ごとに間引く。
 * 幅が分からないとき（pxPerSec が 0）は間引かない。
 */
export function beatLines(totalDur: number, bpm: number, pxPerSec = 0): BeatLine[] {
  if (!(bpm > 0) || !(totalDur > 0)) return [];
  const beat = 60 / bpm;
  let every = 1;
  if (pxPerSec > 0) while (every < 64 && every * beat * pxPerSec < BEAT_MIN_PX) every *= 4;
  if (pxPerSec > 0 && every * beat * pxPerSec < BEAT_MIN_PX) return [];
  const lines: BeatLine[] = [];
  for (let i = 0; i * beat <= totalDur && lines.length < BEAT_MAX_LINES; i += every) {
    lines.push({ t: i * beat, bar: i % 4 === 0 });
  }
  return lines;
}

/** 拍に吸い付く範囲（1 拍に対する割合） */
const SNAP_BEATS = 0.2;

/** 時刻（秒）が拍に近ければ、その拍に合わせる */
export function snapToBeat(t: number, bpm: number): number {
  if (!(bpm > 0)) return t;
  const at = (t * bpm) / 60;
  const near = Math.round(at);
  return Math.abs(at - near) < SNAP_BEATS ? (near * 60) / bpm : t;
}
