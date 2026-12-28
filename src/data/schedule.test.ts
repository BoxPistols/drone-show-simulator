import { describe, expect, it } from 'vitest';
import { addDays, daysBetween, isDateKey, weekdayOf } from '~/hooks/dates';
import { buildSampleEvents, CHECKLIST, CREW, TYPE_META } from './schedule';

/** 1 年分の「今日」。どの日に開いても成り立つことを確かめる */
const DAYS = Array.from({ length: 366 }, (_, i) => addDays('2026-04-19', i));

describe('schedule fixtures', () => {
  it('every sample event has a real date, a time and a unique id, on any day of the year', () => {
    for (const today of DAYS) {
      const events = buildSampleEvents(today);
      expect(events.every((e) => isDateKey(e.date) && /^\d{2}:\d{2}$/.test(e.time))).toBe(true);
      expect(new Set(events.map((e) => e.id)).size).toBe(events.length);
    }
  });

  it('見本の公演は、今日から 6〜12 日後の土曜に来る', () => {
    for (const today of DAYS) {
      const show = buildSampleEvents(today).find((e) => e.title === '東京湾の星座')!;
      const ahead = daysBetween(today, show.date);
      expect(ahead).toBeGreaterThanOrEqual(6);
      expect(ahead).toBeLessThanOrEqual(12);
      expect(weekdayOf(show.date)).toBe('土');
    }
  });

  it('終わった予定と、これからの予定の両方がある', () => {
    for (const today of DAYS) {
      const events = buildSampleEvents(today);
      expect(events.some((e) => e.date < today)).toBe(true);
      expect(events.some((e) => e.date > today)).toBe(true);
    }
  });

  it('同じ日に開けば同じ内容になる', () => {
    expect(buildSampleEvents('2026-04-19')).toEqual(buildSampleEvents('2026-04-19'));
  });

  it('every event has a type recognized by TYPE_META', () => {
    for (const e of buildSampleEvents('2026-04-19')) {
      expect(TYPE_META[e.type]).toBeDefined();
    }
  });

  it('show events have audience numbers', () => {
    for (const e of buildSampleEvents('2026-04-19')) {
      if (e.type === 'show') expect(e.audience).toBeGreaterThan(0);
    }
  });

  it('CREW is non-empty and uses CONFIRMED / PENDING statuses', () => {
    expect(CREW.length).toBeGreaterThan(0);
    for (const c of CREW) {
      expect(['CONFIRMED', 'PENDING']).toContain(c.status);
    }
  });

  it('CHECKLIST exposes a label per item, and every type of event has some', () => {
    for (const c of CHECKLIST) {
      expect(c.label.length).toBeGreaterThan(0);
    }
    for (const type of ['show', 'rehearsal', 'maint'] as const) {
      expect(CHECKLIST.some((c) => c.types.includes(type))).toBe(true);
    }
  });
});
