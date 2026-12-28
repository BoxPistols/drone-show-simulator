/**
 * プレビューを描く間隔（DOM に依存しない）。
 *
 * 1 コマにかかった時間の REST 倍がたつまで、次のコマを描かない。canvas を塗るのに時間のかかる端末でも、
 * メインスレッドの 4 分の 1 が空き、つまみやタイムラインの操作に応えられる。速い端末では、画面の更新のたびに描く。
 */

/** 1 コマにかかった時間の何倍を空けるか（見た目の滑らかさと、操作への応えを比べて決めた値） */
const REST = 4 / 3;

/** 間隔を見直すまでのコマ数。毎コマ変えると、動きがぎくしゃくする */
const WINDOW = 20;
/** 空ける間隔の上限（ミリ秒）。どんなに遅くても、1 秒に 10 コマは描く */
const LONGEST_MS = 100;

export interface Pace {
  /** now（ミリ秒）に描いてよいか。よければ、次の間隔をここから数える */
  ready(now: number): boolean;
  /** 1 コマにかかった時間（ミリ秒）を知らせる */
  took(ms: number): void;
}

export function makePace(): Pace {
  let last = -Infinity;
  let gap = 0;
  let costs: number[] = [];
  return {
    ready(now) {
      if (now - last < gap) return false;
      last = now;
      return true;
    },
    took(ms) {
      costs.push(ms);
      if (costs.length < WINDOW) return;
      // 中央の値を使う。たまに長いコマがあっても、間隔を変えない
      costs.sort((a, b) => a - b);
      gap = Math.min(LONGEST_MS, REST * costs[WINDOW / 2]!);
      costs = [];
    },
  };
}
