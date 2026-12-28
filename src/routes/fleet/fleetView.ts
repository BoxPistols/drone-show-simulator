import type { Drone, DroneStatus } from '~/lib/fleet';

/** この残量（%）を下回ったら「残りわずか」とする。機体の集計（lib/fleet.ts の lowBat）と同じ境目 */
export const LOW_BATTERY = 25;

export type FleetFilter = 'all' | DroneStatus | 'low';
export type ViewMode = 'grid' | 'table';
export type SortKey =
  | 'id'
  | 'status'
  | 'bat'
  | 'rssi'
  | 'model'
  | 'firmware'
  | 'flights'
  | 'hours'
  | 'lastMaint';

export interface Sort {
  key: SortKey;
  desc: boolean;
}

export interface FleetView {
  view: ViewMode;
  filter: FleetFilter;
  q: string;
  /** 詳細を開いている機体 */
  id: string | null;
}

const FILTERS: readonly FleetFilter[] = ['all', 'active', 'charging', 'standby', 'maint', 'low'];

/** 状態で並べるときの順。手当てが要るものを先にする */
const STATUS_ORDER: Readonly<Record<DroneStatus, number>> = {
  maint: 0,
  charging: 1,
  standby: 2,
  active: 3,
};

/** 全角で打っても探せるように半角へ揃える（ＡＳ－０４２ → as-042） */
export function normalizeQuery(q: string): string {
  return q
    .normalize('NFKC')
    .replace(/[‐‑–—ー−]/g, '-')
    .replace(/\s/g, '')
    .toLowerCase();
}

export function filterDrones(drones: readonly Drone[], filter: FleetFilter, q: string): Drone[] {
  const key = normalizeQuery(q);
  return drones.filter((d) => {
    if (filter === 'low' ? d.bat >= LOW_BATTERY : filter !== 'all' && d.status !== filter) {
      return false;
    }
    return !key || d.id.toLowerCase().includes(key);
  });
}

function sortValue(d: Drone, key: SortKey): number | string {
  switch (key) {
    case 'id':
      return d.idx;
    case 'status':
      return STATUS_ORDER[d.status];
    case 'hours':
      return Number(d.hours);
    default:
      return d[key];
  }
}

/** 同じ値どうしは機体の番号順を保つ */
export function sortDrones(drones: readonly Drone[], { key, desc }: Sort): Drone[] {
  const dir = desc ? -1 : 1;
  return [...drones].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    const order =
      typeof x === 'string' && typeof y === 'string'
        ? x.localeCompare(y, 'en', { numeric: true })
        : Number(x) - Number(y);
    return order === 0 ? a.idx - b.idx : order * dir;
  });
}

/** URL の ?view= ?filter= ?q= ?id= から読む。知らない値は既定に戻す */
export function readFleetView(params: URLSearchParams): FleetView {
  const filter = FILTERS.find((f) => f === params.get('filter')) ?? 'all';
  const id = params.get('id');
  return {
    view: params.get('view') === 'table' ? 'table' : 'grid',
    filter,
    q: params.get('q') ?? '',
    id: id && /^AS-\d{3}$/.test(id) ? id : null,
  };
}

/** 既定のままの項目は URL に出さない */
export function writeFleetView(view: FleetView): URLSearchParams {
  const params = new URLSearchParams();
  if (view.view !== 'grid') params.set('view', view.view);
  if (view.filter !== 'all') params.set('filter', view.filter);
  if (view.q) params.set('q', view.q);
  if (view.id) params.set('id', view.id);
  return params;
}
