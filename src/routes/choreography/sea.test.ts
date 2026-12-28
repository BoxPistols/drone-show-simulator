import { describe, expect, it } from 'vitest';
import { EYE_M, viewOf } from './scene2d';
import { makeSea, type Sea } from './sea';

/** 1440×900 のプレビューの大きさ（px）と、編隊までの距離（m） */
const VIEW = viewOf(872, 588);
const DISTANCE = 300;
const WHITE = Float32Array.of(1, 1, 1);

/** 明るさ（0〜255 の赤）の合計と、その重心（画面の左端・水平線からの px） */
function balance(sea: Sea) {
  let sum = 0;
  let x = 0;
  let y = 0;
  for (let row = 0; row < sea.rows; row++) {
    for (let col = 0; col < sea.cols; col++) {
      const v = sea.pixels[(row * sea.cols + col) * 4]!;
      sum += v;
      x += v * (col + 0.5) * sea.cell.x;
      y += v * (row + 0.5) * sea.cell.y;
    }
  }
  return { sum, x: x / sum, y: y / sum };
}

describe('海の映り込み', () => {
  it('編隊の光は、鏡なら映る所のまわりに映る', () => {
    const sea = makeSea(VIEW, [], 1400);
    for (const [x, below] of [
      [300, 60],
      [520, 90],
    ] as const) {
      sea.begin(250);
      sea.add(x, below, WHITE, 0, 240);
      sea.render(3, DISTANCE);
      const seen = balance(sea);
      expect(seen.sum).toBeGreaterThan(0);
      expect(Math.abs(seen.x - x)).toBeLessThan(6);
      expect(Math.abs(seen.y - below)).toBeLessThan(25);
    }
  });

  it('編隊の真下より奥の海には、編隊の光が映らない', () => {
    const sea = makeSea(VIEW, [], 1400);
    sea.begin(250);
    for (let below = 10; below < 140; below += 5) sea.add(436, below, WHITE, 0, 240);
    sea.render(0, DISTANCE);
    const reach = (VIEW.focal * EYE_M) / DISTANCE; // 編隊の真下の海が見える所（水平線から px）
    const bright = Array.from({ length: sea.rows }, (_, row) =>
      Math.max(
        ...sea.pixels
          .slice(row * sea.cols * 4, (row + 1) * sea.cols * 4)
          .filter((_v, i) => i % 4 < 3)
      )
    );
    bright.forEach((v, row) => {
      if ((row + 0.5) * sea.cell.y < reach) expect(v, String(row)).toBe(0);
    });
    expect(Math.max(...bright)).toBeGreaterThan(60);
  });

  it('岸の灯は真下に縦の筋を引き、背景が横へ動くと一緒に動く', () => {
    const lamp = { x: 700, below: 8, far: 1500, color: [900, 900, 900] } as const;
    const sea = makeSea(VIEW, [lamp], 1400);
    const at = (left: number) => {
      const shift = sea.begin(left);
      sea.render(0, DISTANCE);
      const seen = balance(sea);
      return { x: seen.x + shift, y: seen.y };
    };
    expect(Math.abs(at(200).x - 500)).toBeLessThan(4);
    expect(Math.abs(at(201.7).x - 498.3)).toBeLessThan(4);
    // 傾きの標準偏差 0.037 の 2 倍（約 4 度）が、筋の長さの目安
    const degree = (VIEW.focal * Math.PI) / 180;
    expect(at(200).y).toBeGreaterThan(degree);
    expect(at(200).y).toBeLessThan(degree * 6);
  });

  it('波は時刻だけで決まる。同じ時刻なら同じ絵、時刻が進めば違う絵', () => {
    const sea = makeSea(VIEW, [{ x: 700, below: 8, far: 1500, color: [900, 900, 900] }], 1400);
    const at = (time: number) => {
      sea.begin(200);
      for (let x = 300; x < 560; x += 8) sea.add(x, 70, WHITE, 0, 48);
      sea.render(time, DISTANCE);
      return sea.pixels.slice();
    };
    const first = at(12);
    expect(at(12.5)).not.toEqual(first);
    expect(at(12)).toEqual(first);
  });

  it('画面が広くても、計算する目の数は増えない', () => {
    const cells = [900, 1400, 2400].map((w) => {
      const { cols, rows } = makeSea(viewOf(w, w * 0.6), [], w * 1.6);
      return cols * rows;
    });
    expect(Math.max(...cells)).toBeLessThan(cells[0]! * 1.05);
  });
});
