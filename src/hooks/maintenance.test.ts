import { describe, expect, it } from 'vitest';
import { generateFleet } from '~/lib/fleet';
import { applyMaintenance, isMaintChanges, maintenanceLog } from './maintenance';

const fleet = generateFleet();
const today = '2026-04-19';

describe('applyMaintenance', () => {
  it('整備に入れた機体だけを変え、ほかの機体は同じオブジェクトのまま返す', () => {
    const target = fleet.find((d) => d.status === 'active')!;
    const out = applyMaintenance(
      fleet,
      { [target.id]: { status: 'maint', date: '2026-04-18' } },
      today
    );
    expect(out[target.idx]!.status).toBe('maint');
    expect(out.filter((d, i) => d !== fleet[i])).toHaveLength(1);
  });

  it('整備を終えた機体は待機に戻り、最終整備がその日になる', () => {
    const target = fleet.find((d) => d.status === 'maint')!;
    const out = applyMaintenance(
      fleet,
      { [target.id]: { status: 'standby', date: '2026-04-16' } },
      today
    );
    expect(out[target.idx]).toMatchObject({ status: 'standby', gpsLock: true, lastMaint: 3 });
  });
});

describe('maintenanceLog', () => {
  it('新しい順に並び、いちばん新しい日が「最終整備」と一致する', () => {
    for (const d of fleet) {
      const log = maintenanceLog(d, undefined, today);
      expect(log[0]!.daysAgo).toBe(d.lastMaint);
      for (let i = 1; i < log.length; i++) {
        expect(log[i]!.daysAgo).toBeGreaterThan(log[i - 1]!.daysAgo);
      }
    }
  });

  it('同じ機体なら毎回同じ記録で、機体が違えば内容も違う', () => {
    const text = (i: number) =>
      maintenanceLog(fleet[i]!, undefined, today)
        .map((e) => `${String(e.daysAgo)}${e.text}`)
        .join();
    expect(text(41)).toBe(text(41));
    expect(new Set(Array.from({ length: 40 }, (_, i) => text(i))).size).toBeGreaterThan(30);
  });

  it('利用者が変えた内容が先頭に来る', () => {
    const d = { ...fleet[0]!, lastMaint: 0 };
    const log = maintenanceLog(d, { status: 'standby', date: today }, today);
    expect(log[0]).toMatchObject({ daysAgo: 0, text: '整備を終えて待機に戻した' });
    expect(log[1]!.daysAgo).toBeGreaterThan(0);
  });
});

describe('保存した値の検査', () => {
  it('壊れた値を受け付けない', () => {
    expect(isMaintChanges({ 'AS-001': { status: 'maint', date: '2026-04-01' } })).toBe(true);
    expect(isMaintChanges({})).toBe(true);
    expect(isMaintChanges({ 'AS-001': { status: 'lost', date: '2026-04-01' } })).toBe(false);
    expect(isMaintChanges({ 'AS-001': { status: 'maint', date: 'きのう' } })).toBe(false);
    expect(isMaintChanges([])).toBe(false);
    expect(isMaintChanges(null)).toBe(false);
  });
});
