/**
 * 運航の予定。見本の予定は、開いた日から見て自然な日付になるようにその場で作る
 * （決まった日付で書くと、時間が経つほど全部が過去になる）。
 */
import { addDays, weekdayOf } from '~/hooks/dates';

export type EventType = 'show' | 'rehearsal' | 'maint';

export interface ScheduleEvent {
  id: string;
  /** 端末の日付、YYYY-MM-DD */
  date: string;
  /** 始まる時刻、HH:MM */
  time: string;
  type: EventType;
  title: string;
  venue: string;
  /** 長さ（分） */
  duration: number;
  /** 使う機体の数。決めていなければ省く */
  drones?: number;
  /** 来場の見込み（人） */
  audience?: number;
  notes?: string;
  /** 見本として作った予定。利用者が足した予定には付かない */
  sample?: boolean;
}

export const TYPE_META: Readonly<
  Record<EventType, { label: string; icon: 'star' | 'repeat' | 'wrench' }>
> = {
  show: { label: '本番', icon: 'star' },
  rehearsal: { label: 'リハ', icon: 'repeat' },
  maint: { label: '整備', icon: 'wrench' },
};

/** 6 分 8 秒の演目に、離陸と着陸を足した長さ（分） */
const SHOW_MINUTES = 12;

/** 見本の中心になる公演の日：今日から 6〜12 日後の土曜 */
function nextShowDay(today: string): string {
  for (let i = 6; i < 12; i++) {
    const day = addDays(today, i);
    if (weekdayOf(day) === '土') return day;
  }
  return addDays(today, 12);
}

/**
 * 見本の予定。公演の日を基準に、通し稽古・整備・リハーサル・点検を前後へ並べる。
 * 同じ日に開けば毎回同じ内容になる。
 */
export function buildSampleEvents(today: string): ScheduleEvent[] {
  const show = nextShowDay(today);
  const at = (
    offset: number,
    event: Omit<ScheduleEvent, 'id' | 'date' | 'sample'>
  ): ScheduleEvent => {
    const date = addDays(show, offset);
    return { ...event, date, id: `sample-${date}-${event.type}`, sample: true };
  };
  const rehearsal = { type: 'rehearsal', duration: 30, drones: 660 } as const;
  const performance = { type: 'show', duration: SHOW_MINUTES, drones: 660 } as const;

  return [
    at(-21, { ...rehearsal, title: '通し稽古', venue: '河川敷の飛行場', time: '19:30' }),
    at(-14, {
      ...performance,
      title: '港の灯',
      venue: '港の公園',
      time: '20:00',
      audience: 12000,
    }),
    at(-13, {
      ...performance,
      title: '港の灯（2日目）',
      venue: '港の公園',
      time: '20:00',
      audience: 9500,
    }),
    at(-10, {
      type: 'maint',
      title: '定期整備',
      venue: '機体倉庫',
      time: '09:00',
      duration: 240,
      notes: 'AS-100〜AS-200 を点検',
    }),
    at(-4, { ...rehearsal, title: '技術確認', venue: '湾岸の会場', time: '21:00' }),
    at(-1, { ...rehearsal, title: '本番前リハーサル', venue: '湾岸の会場', time: '21:00' }),
    at(0, {
      ...performance,
      title: '東京湾の星座',
      venue: '湾岸の会場',
      time: '19:00',
      audience: 18000,
    }),
    at(1, {
      ...performance,
      title: '東京湾の星座（2日目）',
      venue: '湾岸の会場',
      time: '19:00',
      audience: 20000,
    }),
    at(3, {
      type: 'maint',
      title: '公演後の点検',
      venue: '機体倉庫',
      time: '10:00',
      duration: 180,
      notes: 'プロペラと電池を全機で確かめる',
    }),
    at(13, { ...rehearsal, title: 'リハーサル', venue: '川沿いの公園', time: '20:30' }),
    at(14, {
      ...performance,
      title: '特別公演',
      venue: '川沿いの公園',
      time: '19:30',
      audience: 9000,
    }),
    at(26, {
      type: 'maint',
      title: '定期整備',
      venue: '機体倉庫',
      time: '09:00',
      duration: 240,
      notes: 'AS-201〜AS-300 を点検',
    }),
  ];
}

export type CrewStatus = 'CONFIRMED' | 'PENDING';

export interface CrewMember {
  name: string;
  role: string;
  /** はじめの返事。予定ごとに画面で変えられる */
  status: CrewStatus;
}

/** 当日の担当（名前は架空） */
export const CREW: readonly CrewMember[] = [
  { name: '森 亮太', role: '飛行責任者', status: 'CONFIRMED' },
  { name: '佐藤 美咲', role: '振付', status: 'CONFIRMED' },
  { name: '原 直人', role: '安全管理', status: 'CONFIRMED' },
  { name: '田中 健', role: '地上班', status: 'CONFIRMED' },
  { name: '小林 陽子', role: '音響', status: 'PENDING' },
];

export interface ChecklistItem {
  id: string;
  label: string;
  /** 予定の何日前までに済ませるか */
  dueDays: number;
  /** この項目が要る予定の種類 */
  types: readonly EventType[];
}

const FLIGHT = ['show', 'rehearsal'] as const;

/** 当日までの確認。期限の早い順に並べる（日数は見本の値） */
export const CHECKLIST: readonly ChecklistItem[] = [
  { id: 'permit', label: '飛行の許可・承認を受ける', dueDays: 30, types: FLIGHT },
  { id: 'insurance', label: '保険の加入を確かめる', dueDays: 21, types: ['show'] },
  { id: 'venue', label: '会場の使用許可を受ける', dueDays: 21, types: FLIGHT },
  { id: 'crowd', label: '観客の動線と警備を決める', dueDays: 14, types: ['show'] },
  { id: 'landing', label: '緊急着陸の場所を決める', dueDays: 7, types: FLIGHT },
  { id: 'battery', label: '全機の電池を校正する', dueDays: 3, types: FLIGHT },
  { id: 'wind', label: '風の予報を見る（5m/s 未満）', dueDays: 1, types: FLIGHT },
  { id: 'sound', label: '音と光のずれを合わせる', dueDays: 0, types: FLIGHT },
  { id: 'gather', label: '対象の機体を倉庫に集める', dueDays: 1, types: ['maint'] },
  { id: 'record', label: '点検の結果を記録する', dueDays: 0, types: ['maint'] },
  { id: 'return', label: '終えた機体を待機に戻す', dueDays: 0, types: ['maint'] },
];
