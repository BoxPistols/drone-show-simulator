/** 運航ページで利用者が変えた内容。この端末の localStorage にだけ保存する */
import {
  CHECKLIST,
  TYPE_META,
  type ChecklistItem,
  type CrewMember,
  type CrewStatus,
  type ScheduleEvent,
} from '~/data/schedule';
import { addDays, isDateKey } from '~/hooks/dates';

export const STORE_KEY = 'astra-flock-schedule';

export interface ScheduleStore {
  /** 利用者が足した予定 */
  events: readonly ScheduleEvent[];
  hideSample: boolean;
  /** 予定の id → 確認の項目の id → 済んだか */
  checks: Readonly<Record<string, Readonly<Record<string, boolean>>>>;
  /** 予定の id → 担当の名前 → 返事 */
  crew: Readonly<Record<string, Readonly<Record<string, CrewStatus>>>>;
}

export const EMPTY_STORE: ScheduleStore = { events: [], hideSample: false, checks: {}, crew: {} };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const isTable = (v: unknown, ok: (cell: unknown) => boolean): boolean =>
  isRecord(v) && Object.values(v).every((row) => isRecord(row) && Object.values(row).every(ok));

export function isTime(v: unknown): v is string {
  return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

function isEvent(v: unknown): v is ScheduleEvent {
  if (!isRecord(v)) return false;
  return (
    [v.id, v.title, v.venue].every((s) => typeof s === 'string') &&
    typeof v.type === 'string' &&
    Object.keys(TYPE_META).includes(v.type) &&
    isDateKey(v.date) &&
    isTime(v.time) &&
    typeof v.duration === 'number' &&
    [v.drones, v.audience].every((n) => n === undefined || typeof n === 'number') &&
    (v.notes === undefined || typeof v.notes === 'string')
  );
}

export function isScheduleStore(v: unknown): v is ScheduleStore {
  return (
    isRecord(v) &&
    Array.isArray(v.events) &&
    v.events.every(isEvent) &&
    typeof v.hideSample === 'boolean' &&
    isTable(v.checks, (c) => typeof c === 'boolean') &&
    isTable(v.crew, (c) => c === 'CONFIRMED' || c === 'PENDING')
  );
}

/** 日付と時刻の早い順 */
export function sortEvents(events: readonly ScheduleEvent[]): ScheduleEvent[] {
  return [...events].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
}

export function groupByDate(events: readonly ScheduleEvent[]): Map<string, ScheduleEvent[]> {
  const map = new Map<string, ScheduleEvent[]>();
  for (const e of sortEvents(events)) {
    const list = map.get(e.date);
    if (list) list.push(e);
    else map.set(e.date, [e]);
  }
  return map;
}

/** 最初に開く日：今日か、それより後でいちばん近い予定の日。無ければ今日 */
export function firstDay(events: readonly ScheduleEvent[], today: string): string {
  return sortEvents(events).find((e) => e.date >= today)?.date ?? today;
}

export interface CheckState {
  done: boolean;
  /** いつまでに済ませるか */
  due: string;
  /** 済んでいないまま期限を過ぎた */
  late: boolean;
}

/** 確認の状態。見本の予定は、期限の来た項目を済みとして見せる */
export function checkState(
  event: ScheduleEvent,
  item: ChecklistItem,
  today: string,
  saved: boolean | undefined
): CheckState {
  const due = addDays(event.date, -item.dueDays);
  const done = saved ?? (event.sample === true && due <= today);
  return { done, due, late: !done && due < today && event.date >= today };
}

/** その種類の予定に要る確認の項目と、いまの状態。期限の早い順 */
export function checksOf(
  event: ScheduleEvent,
  today: string,
  saved: Readonly<Record<string, boolean>> | undefined
): (CheckState & { item: ChecklistItem })[] {
  return CHECKLIST.filter((item) => item.types.includes(event.type)).map((item) => ({
    item,
    ...checkState(event, item, today, saved?.[item.id]),
  }));
}

/** 担当の返事。画面で変えていなければ、はじめの返事（終わった見本の予定は全員参加） */
export function crewStatus(
  event: ScheduleEvent,
  member: CrewMember,
  today: string,
  saved: CrewStatus | undefined
): CrewStatus {
  if (saved) return saved;
  if (!event.sample) return 'PENDING';
  return event.date < today ? 'CONFIRMED' : member.status;
}
