import { describe, expect, it } from 'vitest';
import { buildSampleEvents, CHECKLIST, CREW, type ScheduleEvent } from '~/data/schedule';
import {
  checksOf,
  checkState,
  crewStatus,
  EMPTY_STORE,
  firstDay,
  groupByDate,
  isScheduleStore,
} from './scheduleStore';

const today = '2026-04-19';
const own: ScheduleEvent = {
  id: 'own-1',
  date: '2026-04-28',
  time: '19:00',
  type: 'show',
  title: '港の灯',
  venue: '',
  duration: 12,
};

describe('保存した値の検査', () => {
  it('正しい形だけを受け付ける', () => {
    expect(isScheduleStore(EMPTY_STORE)).toBe(true);
    expect(isScheduleStore({ ...EMPTY_STORE, events: [own] })).toBe(true);
    expect(isScheduleStore({ ...EMPTY_STORE, events: [{ ...own, date: '2026-02-31' }] })).toBe(
      false
    );
    for (const type of ['party', 'toString']) {
      expect(isScheduleStore({ ...EMPTY_STORE, events: [{ ...own, type }] })).toBe(false);
    }
    expect(isScheduleStore({ ...EMPTY_STORE, checks: { a: { b: 'yes' } } })).toBe(false);
    expect(isScheduleStore({ ...EMPTY_STORE, crew: { a: { b: 'MAYBE' } } })).toBe(false);
    expect(isScheduleStore(null)).toBe(false);
    expect(isScheduleStore([])).toBe(false);
  });
});

describe('予定の並び', () => {
  it('同じ日の予定を時刻の早い順にまとめる', () => {
    const map = groupByDate([own, { ...own, id: 'own-2', time: '09:30' }]);
    expect(map.get('2026-04-28')!.map((e) => e.id)).toEqual(['own-2', 'own-1']);
  });

  it('最初に開くのは、今日以降でいちばん近い予定の日', () => {
    expect(firstDay([{ ...own, date: '2026-04-01' }, own], today)).toBe('2026-04-28');
    expect(firstDay([{ ...own, date: today }, own], today)).toBe(today);
    expect(firstDay([{ ...own, date: '2026-04-01' }], today)).toBe(today);
  });
});

describe('当日までの確認', () => {
  const permit = CHECKLIST.find((c) => c.id === 'permit')!;
  const wind = CHECKLIST.find((c) => c.id === 'wind')!;

  it('見本の予定は、期限の来た項目だけを済みにする', () => {
    const sample = { ...own, sample: true };
    expect(checkState(sample, permit, today, undefined)).toMatchObject({ done: true, late: false });
    expect(checkState(sample, wind, today, undefined)).toMatchObject({
      done: false,
      due: '2026-04-27',
      late: false,
    });
  });

  it('利用者の予定は、期限を過ぎた項目を知らせる。終わった予定では知らせない', () => {
    expect(checkState(own, permit, today, undefined)).toMatchObject({ done: false, late: true });
    expect(checkState(own, permit, today, true)).toMatchObject({ done: true, late: false });
    expect(checkState(own, permit, '2026-05-01', undefined).late).toBe(false);
  });
});

describe('予定に要る確認の項目', () => {
  it('種類に合う項目だけを、保存した印を重ねて返す', () => {
    const items = checksOf(own, today, { permit: true });
    expect(items.map((i) => i.item.id)).toEqual(
      CHECKLIST.filter((c) => c.types.includes('show')).map((c) => c.id)
    );
    expect(items.filter((i) => i.done).map((i) => i.item.id)).toEqual(['permit']);
    expect(checksOf({ ...own, type: 'maint' }, today, undefined).map((i) => i.item.id)).toEqual([
      'gather',
      'record',
      'return',
    ]);
  });
});

describe('担当の返事', () => {
  it('変えた返事がいちばん強く、終わった見本の予定は全員参加になる', () => {
    const waiting = CREW.find((c) => c.status === 'PENDING')!;
    const sample = buildSampleEvents(today).find((e) => e.date < today)!;
    expect(crewStatus(sample, waiting, today, undefined)).toBe('CONFIRMED');
    expect(crewStatus(sample, waiting, today, 'PENDING')).toBe('PENDING');
    expect(crewStatus(own, waiting, today, undefined)).toBe('PENDING');
  });
});
