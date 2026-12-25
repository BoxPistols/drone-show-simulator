import { describe, expect, it } from 'vitest';
import { generateFleet } from '~/lib/fleet';
import {
  filterDrones,
  LOW_BATTERY,
  normalizeQuery,
  readFleetView,
  sortDrones,
  writeFleetView,
} from './fleetView';
import { STATUS_LOOK } from './status';

const fleet = generateFleet();

describe('STATUS_LOOK', () => {
  it('4 つの状態すべてに、名前と、互いに違う形の印がある', () => {
    expect(Object.keys(STATUS_LOOK)).toEqual(['active', 'charging', 'standby', 'maint']);
    const looks = Object.values(STATUS_LOOK);
    expect(new Set(looks.map((l) => l.label)).size).toBe(4);
    expect(new Set(looks.map((l) => l.icon)).size).toBe(4);
  });
});

describe('filterDrones', () => {
  it('全角で打った ID でも見つかる', () => {
    expect(normalizeQuery(' ＡＳ－０４２ ')).toBe('as-042');
    expect(normalizeQuery('ASー042')).toBe('as-042');
    expect(filterDrones(fleet, 'all', 'ＡＳ－０４２').map((d) => d.id)).toEqual(['AS-042']);
    expect(filterDrones(fleet, 'all', '０４２').map((d) => d.id)).toEqual(['AS-042']);
  });

  it('状態と残量で絞り込む', () => {
    expect(filterDrones(fleet, 'maint', '').every((d) => d.status === 'maint')).toBe(true);
    const low = filterDrones(fleet, 'low', '');
    expect(low.length).toBeGreaterThan(0);
    expect(low.every((d) => d.bat < LOW_BATTERY)).toBe(true);
    expect(filterDrones(fleet, 'all', '')).toHaveLength(fleet.length);
  });
});

describe('sortDrones', () => {
  it('数の項目は数として並べる（飛行時間は文字で持っている）', () => {
    const hours = sortDrones(fleet, { key: 'hours', desc: true }).map((d) => Number(d.hours));
    for (let i = 1; i < hours.length; i++) expect(hours[i]!).toBeLessThanOrEqual(hours[i - 1]!);
  });

  it('同じ値どうしは機体の番号順のまま', () => {
    const byModel = sortDrones(fleet, { key: 'model', desc: false });
    for (let i = 1; i < byModel.length; i++) {
      if (byModel[i]!.model === byModel[i - 1]!.model) {
        expect(byModel[i]!.idx).toBeGreaterThan(byModel[i - 1]!.idx);
      }
    }
  });

  it('状態で並べると、整備中が先に来る', () => {
    expect(sortDrones(fleet, { key: 'status', desc: false })[0]!.status).toBe('maint');
  });

  it('元の配列は変えない', () => {
    const before = fleet.map((d) => d.id);
    sortDrones(fleet, { key: 'bat', desc: false });
    expect(fleet.map((d) => d.id)).toEqual(before);
  });
});

describe('URL との対応', () => {
  it('書いた内容を読み戻せて、既定のままの項目は URL に出ない', () => {
    const view = { view: 'table', filter: 'low', q: '04', id: 'AS-042' } as const;
    expect(readFleetView(writeFleetView(view))).toEqual(view);
    expect(writeFleetView({ view: 'grid', filter: 'all', q: '', id: null }).toString()).toBe('');
  });

  it('知らない値は既定に戻す', () => {
    const view = readFleetView(new URLSearchParams('view=3d&filter=broken&id=<script>'));
    expect(view).toEqual({ view: 'grid', filter: 'all', q: '', id: null });
  });
});
