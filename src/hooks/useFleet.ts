import { useCallback, useMemo } from 'react';
import { fleetStats, generateFleet, type Drone, type FleetStats } from '~/lib/fleet';
import {
  applyMaintenance,
  isMaintChanges,
  MAINT_KEY,
  type MaintChange,
  type MaintChanges,
} from './maintenance';
import { usePersistedState } from './usePersistedState';

interface Fleet {
  drones: readonly Drone[];
  stats: FleetStats;
  /** この端末で変えた整備の状態（変えていない機体は入らない） */
  changes: MaintChanges;
  /** 整備に入れる（maint）か、整備を終えて待機に戻す（standby）。保存できたら true */
  setMaintenance: (id: string, status: MaintChange['status']) => boolean;
}

/**
 * 機体の一覧。機体ページで変えた整備の状態を重ねる。
 * 「飛ばせる機体」は、運航・振付・書き出しのどれも stats.flyable を使う（ページごとに数え直さない）
 */
export function useFleet(today: string): Fleet {
  const [changes, setChanges] = usePersistedState<MaintChanges>(MAINT_KEY, {}, isMaintChanges);
  const base = useMemo(() => generateFleet(), []);
  const drones = useMemo(() => applyMaintenance(base, changes, today), [base, changes, today]);
  const stats = useMemo(() => fleetStats(drones), [drones]);
  const setMaintenance = useCallback(
    (id: string, status: MaintChange['status']) =>
      setChanges((prev) => ({ ...prev, [id]: { status, date: today } })),
    [setChanges, today]
  );
  return { drones, stats, changes, setMaintenance };
}
