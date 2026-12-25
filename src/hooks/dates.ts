/**
 * 端末の日付の計算。日付は時刻を持たない `YYYY-MM-DD` の文字で持ち回る
 * （Date のまま比べると、時差や夏時間で 1 日ずれるため）。
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** 端末の日付を `YYYY-MM-DD` にする */
export function toDateKey(d: Date): string {
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** その日の正午。日付の足し引きは正午で行うと、夏時間の切り替わりをまたいでも日がずれない */
export function noonOf(key: string): Date {
  return new Date(`${key}T12:00:00`);
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = noonOf(value);
  // 2026-02-31 のような実在しない日は、Date が翌月へ繰り上げるので元の文字と合わなくなる
  return !Number.isNaN(d.getTime()) && toDateKey(d) === value;
}

export function addDays(key: string, days: number): string {
  const d = noonOf(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

/** from から to までの日数（過去なら負） */
export function daysBetween(from: string, to: string): number {
  return Math.round((noonOf(to).getTime() - noonOf(from).getTime()) / 86_400_000);
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;

export function weekdayOf(key: string): string {
  return WEEKDAYS[noonOf(key).getDay()]!;
}

/** `1月9日（土）`。年が基準の日と違うときだけ `2027年` を付ける */
export function formatDay(key: string, today: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const year = today.startsWith(String(y)) ? '' : `${String(y)}年`;
  return `${year}${String(m)}月${String(d)}日（${weekdayOf(key)}）`;
}

/** `今日` `明日` `あと16日` `3日前` */
export function formatDistance(key: string, today: string): string {
  const days = daysBetween(today, key);
  if (days === 0) return '今日';
  if (days === 1) return '明日';
  if (days === -1) return '昨日';
  return days > 0 ? `あと${String(days)}日` : `${String(-days)}日前`;
}
