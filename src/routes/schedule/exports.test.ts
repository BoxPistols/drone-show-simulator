import { describe, expect, it } from 'vitest';
import type { ScheduleEvent } from '~/data/schedule';
import { inviteText, timeRange, toCsv, toIcs } from './exports';

const event: ScheduleEvent = {
  id: 'own-1',
  date: '2026-04-28',
  time: '19:00',
  type: 'show',
  title: '港の灯',
  venue: '港の公園',
  duration: 12,
  drones: 660,
  audience: 9500,
};

describe('timeRange', () => {
  it('終わりの時刻を出し、日をまたぐときは「翌」を付ける', () => {
    expect(timeRange(event)).toBe('19:00〜19:12');
    expect(timeRange({ ...event, time: '23:50', duration: 30 })).toBe('23:50〜翌0:20');
  });
});

describe('toCsv', () => {
  it('Excel が文字化けしないよう BOM を付け、行の終わりは CRLF にする', () => {
    const csv = toCsv([event]);
    expect(csv.startsWith('\uFEFF日付,')).toBe(true);
    expect(csv.split('\r\n')[1]).toBe('2026-04-28,19:00,12,本番,港の灯,港の公園,660,9500,,');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('区切り・引用符・改行を含む値を囲む', () => {
    const csv = toCsv([{ ...event, title: '港の灯, "再演"', notes: '1行目\n2行目' }]);
    expect(csv).toContain('"港の灯, ""再演"""');
    expect(csv).toContain('"1行目\n2行目"');
  });
});

describe('toIcs', () => {
  const now = new Date('2026-04-19T00:00:00Z');
  const ics = toIcs({ ...event, title: '港の灯; 1日目, 夜', notes: '長いメモ'.repeat(20) }, now);
  /** 折った行を元に戻す */
  const unfolded = ics.replace(/\r\n /g, '');

  it('開始と終了を協定世界時で書く', () => {
    const utc = (d: Date) => d.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const start = new Date('2026-04-28T19:00:00');
    expect(unfolded).toContain(`DTSTART:${utc(start)}\r\n`);
    expect(unfolded).toContain(`DTEND:${utc(new Date(start.getTime() + 12 * 60_000))}\r\n`);
    expect(unfolded).toContain('DTSTAMP:20260419T000000Z\r\n');
  });

  it('区切りの文字を打ち消し、1 行を 75 バイトまでに折る', () => {
    expect(unfolded).toContain('SUMMARY:港の灯\\; 1日目\\, 夜\r\n');
    for (const line of ics.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    }
    expect(unfolded).toContain('長いメモ'.repeat(20));
  });
});

describe('inviteText', () => {
  it('日時・場所・担当と、返事を待っている人を書く', () => {
    const text = inviteText(
      event,
      [
        { name: '甲', role: '振付', status: 'CONFIRMED' },
        { name: '乙', role: '音響', status: 'PENDING' },
      ],
      '2026-04-19'
    );
    expect(text).toContain('【招集】港の灯（本番）');
    expect(text).toContain('日時：4月28日（火） 19:00〜19:12');
    expect(text).toContain('返事をお願いします：乙');
    expect(text).not.toContain('undefined');
  });
});
