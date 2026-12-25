import { describe, expect, it } from 'vitest';
import { fmtClock, fmtSeconds, parseBpm } from './format';
import { beatLines, snapToBeat, tickStep } from './ruler';

describe('tickStep', () => {
  it('文字が重ならない範囲で最も細かい間隔を選ぶ', () => {
    expect(tickStep(12)).toBe(5);
    expect(tickStep(3)).toBe(30); // 1136px に 368 秒
    expect(tickStep(1)).toBe(60);
    expect(tickStep(0.01)).toBe(300);
  });
  it('幅が分からないときも、数を増やしすぎない', () => {
    expect(tickStep(0)).toBe(30);
  });
});

describe('beatLines', () => {
  it('幅が分からないときは全部の拍を返し、4 拍ごとに区切りにする', () => {
    const lines = beatLines(60, 120);
    expect(lines).toHaveLength(121);
    expect(lines.filter((l) => l.bar)).toHaveLength(31);
  });
  it('詰まりすぎる縮尺では 4 拍・16 拍ごとに間引く', () => {
    expect(beatLines(60, 120, 20)).toHaveLength(121); // 1 拍 10px
    expect(beatLines(60, 120, 4)).toHaveLength(31); // 4 拍 8px
    expect(beatLines(60, 120, 1)).toHaveLength(8); // 16 拍 8px
    expect(beatLines(60, 120, 0.01)).toHaveLength(0);
  });
  it('壊れた値でも止まらない', () => {
    expect(beatLines(60, 0)).toEqual([]);
    expect(beatLines(60, Number.NaN)).toEqual([]);
    expect(beatLines(1e9, 300).length).toBeLessThanOrEqual(2000);
  });
});

describe('snapToBeat', () => {
  it('拍の近くだけ吸い付く', () => {
    expect(snapToBeat(10.06, 120)).toBe(10);
    expect(snapToBeat(10.2, 120)).toBe(10.2);
    expect(snapToBeat(10.06, 0)).toBe(10.06);
  });
});

describe('format', () => {
  it('時刻と秒', () => {
    expect(fmtClock(83.9)).toBe('01:23');
    expect(fmtClock(-1)).toBe('00:00');
    expect([38, 37.5, 37.04].map(fmtSeconds)).toEqual(['38', '37.5', '37']);
  });
  it('BPM は全角の数字も読み、範囲に収める', () => {
    expect(parseBpm('１２８')).toBe(128);
    expect(parseBpm('9')).toBe(30);
    expect(parseBpm('999')).toBe(300);
    expect(parseBpm('')).toBeNull();
    expect(parseBpm('はやい')).toBeNull();
  });
});
