import { within } from './limits';

/** 秒 → 「01:23」 */
export function fmtClock(s: number): string {
  const sec = Math.max(0, Math.floor(s));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** 秒 → 「38」「37.5」。端数があるときだけ小数を 1 桁付ける */
export function fmtSeconds(s: number): string {
  const r = Math.round(s * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** 打ち込まれた BPM。全角の数字も読み、範囲の外は近い値に直す。数でなければ null */
export function parseBpm(text: string): number | null {
  const v = Number.parseInt(text.normalize('NFKC').trim(), 10);
  return within('bpm', v);
}
