import { describe, expect, it } from 'vitest';
import {
  addDays,
  daysBetween,
  formatDay,
  formatDistance,
  isDateKey,
  toDateKey,
  weekdayOf,
} from './dates';

describe('日付の計算', () => {
  it('端末の日付で、桁を揃えた文字にする', () => {
    expect(toDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('月や年をまたいで足し引きできる', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
    expect(daysBetween('2026-02-27', '2026-03-01')).toBe(2);
    expect(daysBetween('2027-01-02', '2026-12-30')).toBe(-3);
  });

  it('実在しない日や別の形の文字を受け付けない', () => {
    expect(isDateKey('2026-04-28')).toBe(true);
    expect(isDateKey('2026-02-31')).toBe(false);
    expect(isDateKey('2026-4-28')).toBe(false);
    expect(isDateKey(null)).toBe(false);
  });

  it('画面に出す形にする。年は基準の日と違うときだけ付ける', () => {
    expect(weekdayOf('2026-04-28')).toBe('火');
    expect(formatDay('2026-04-28', '2026-04-19')).toBe('4月28日（火）');
    expect(formatDay('2027-01-09', '2026-12-24')).toBe('2027年1月9日（土）');
    expect(formatDistance('2026-04-28', '2026-04-19')).toBe('あと9日');
    expect(formatDistance('2026-04-19', '2026-04-19')).toBe('今日');
    expect(formatDistance('2026-04-20', '2026-04-19')).toBe('明日');
    expect(formatDistance('2026-04-16', '2026-04-19')).toBe('3日前');
  });
});
