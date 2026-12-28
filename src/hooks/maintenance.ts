/**
 * 機体の整備。利用者が「整備に入れる・終える」で変えた状態は、この端末に保存する。
 * それより前の記録は見本で、機体の番号から決まった並びを作る（同じ機体なら毎回同じ）。
 */
import type { Drone } from '~/lib/fleet';
import { prng } from '~/lib/prng';
import { daysBetween, isDateKey } from './dates';

export const MAINT_KEY = 'astra-flock-fleet-maintenance';

export interface MaintChange {
  /** maint = 整備に入れた、standby = 整備を終えて待機に戻した */
  status: 'maint' | 'standby';
  /** 変えた日（端末の日付、YYYY-MM-DD） */
  date: string;
}
/** 機体の ID → 最後に変えた内容 */
export type MaintChanges = Readonly<Record<string, MaintChange>>;

export interface MaintEntry {
  daysAgo: number;
  text: string;
  kind: 'done' | 'found';
}

export function isMaintChanges(value: unknown): value is MaintChanges {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  return Object.values(value).every((v: unknown) => {
    if (typeof v !== 'object' || v === null) return false;
    const { status, date } = v as Partial<MaintChange>;
    return (status === 'maint' || status === 'standby') && isDateKey(date);
  });
}

/** 保存した変更を一覧に重ねる。変更の無い機体は同じオブジェクトのまま返す（格子の描き直しを減らす） */
export function applyMaintenance(
  drones: readonly Drone[],
  changes: MaintChanges,
  today: string
): Drone[] {
  return drones.map((d) => {
    const change = changes[d.id];
    if (!change) return d;
    if (change.status === 'maint') return { ...d, status: 'maint', gpsLock: false };
    const daysAgo = Math.max(0, daysBetween(change.date, today));
    return { ...d, status: 'standby', gpsLock: true, lastMaint: daysAgo };
  });
}

const DONE = [
  '定期点検',
  'プロペラを 4 枚とも交換',
  'モーターの交換と回転の確認',
  '電池の交換と校正',
  '灯火の明るさを調整',
] as const;
const FOUND = ['着地の衝撃を検知。脚と枠を点検', '方位の誤差を検知。再校正'] as const;

/** 新しい順の整備の記録。いちばん新しい日付は、一覧の「最終整備」と必ず一致する */
export function maintenanceLog(
  drone: Drone,
  change: MaintChange | undefined,
  today: string
): MaintEntry[] {
  const out: MaintEntry[] = [];
  let daysAgo = drone.lastMaint;
  if (change) {
    const since = Math.max(0, daysBetween(change.date, today));
    out.push({
      daysAgo: since,
      text: change.status === 'maint' ? '整備に入れた' : '整備を終えて待機に戻した',
      kind: change.status === 'maint' ? 'found' : 'done',
    });
    // 終えた日を lastMaint が指しているので、見本の記録はその前から始める
    if (change.status === 'standby') daysAgo = since + 24;
  }
  const r = prng(drone.idx * 97 + 13);
  // 線形合同法は種の近い 1 個目どうしが似るので、捨ててから使う
  for (let i = 0; i < 4; i++) r();
  for (let i = 0; i < 3; i++) {
    const found = i > 0 && r() < 0.3;
    const list = found ? FOUND : DONE;
    out.push({
      daysAgo,
      text:
        i === 2
          ? `ファームウェアを ${drone.firmware} に更新`
          : list[Math.floor(r() * list.length)]!,
      kind: found ? 'found' : 'done',
    });
    daysAgo += 18 + Math.floor(r() * 24);
  }
  return out;
}
