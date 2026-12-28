import { expect, it } from 'vitest';
import { makePace } from './pace';

/** 画面が 1 秒に hz 回更新される端末で、1 コマに ms ミリ秒かかるときの、1 秒あたりのコマ数 */
function framesPerSecond(ms: number, hz = 60): number {
  const pace = makePace();
  let drawn = 0;
  // 間隔が決まるまでの 2 秒を除いた、あとの 2 秒を数える
  for (let i = 0; i < hz * 4; i++) {
    if (!pace.ready((i * 1000) / hz)) continue;
    pace.took(ms);
    if (i >= hz * 2) drawn++;
  }
  return drawn / 2;
}

it('軽ければ画面の更新のたびに描き、重いほど間を空ける', () => {
  expect(framesPerSecond(4)).toBe(60);
  expect(framesPerSecond(12)).toBe(60);
  expect(framesPerSecond(20)).toBe(30);
  expect(framesPerSecond(30)).toBe(20);
  expect(framesPerSecond(500)).toBe(10);
});

it('更新の速い画面でも、描くのに使うのはメインスレッドの 4 分の 3 まで', () => {
  for (const hz of [60, 120, 144]) {
    for (const ms of [3, 6, 10, 15, 25]) {
      expect((framesPerSecond(ms, hz) * ms) / 1000, `${ms}ms ${hz}Hz`).toBeLessThanOrEqual(0.76);
    }
  }
});

it('たまに長いコマがあっても、間隔を変えない。軽くなれば元に戻す', () => {
  const pace = makePace();
  const run = (n: number, ms: (i: number) => number, from: number) => {
    let drawn = 0;
    for (let i = 0; i < n; i++) {
      if (!pace.ready(((from + i) * 1000) / 60)) continue;
      pace.took(ms(i));
      drawn++;
    }
    return drawn;
  };
  expect(run(60, (i) => (i % 10 === 0 ? 90 : 5), 0)).toBe(60);
  expect(run(120, () => 14, 60)).toBeLessThan(80);
  run(120, () => 5, 180);
  expect(run(60, () => 5, 300)).toBe(60);
});
