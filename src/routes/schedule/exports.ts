/** 予定の書き出し（CSV・カレンダー・招集の文面）。文字を作るだけで、保存やコピーは呼ぶ側が行う */
import { TYPE_META, type CrewMember, type CrewStatus, type ScheduleEvent } from '~/data/schedule';
import { formatDay } from '~/hooks/dates';

const pad = (n: number) => String(n).padStart(2, '0');

/** 始まりと終わりの日時（端末の時刻） */
export function eventSpan(e: ScheduleEvent): { start: Date; end: Date } {
  const start = new Date(`${e.date}T${e.time}:00`);
  return { start, end: new Date(start.getTime() + e.duration * 60_000) };
}

/** `19:00〜19:12`。日をまたぐときは `23:50〜翌0:20` */
export function timeRange(e: ScheduleEvent): string {
  const { start, end } = eventSpan(e);
  const nextDay = end.getDate() !== start.getDate();
  const until = `${nextDay ? `翌${String(end.getHours())}` : pad(end.getHours())}:${pad(end.getMinutes())}`;
  return `${e.time}〜${until}`;
}

const CSV_HEAD = [
  '日付',
  '開始',
  '長さ（分）',
  '種類',
  '名前',
  '場所',
  '機体の数',
  '来場の見込み',
  'メモ',
  '見本',
];

/** 区切りや引用符を含む値は、引用符で囲む（RFC 4180） */
function csvCell(v: string | number | undefined): string {
  const s = v === undefined ? '' : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** 表計算で開く CSV。先頭の BOM が無いと Excel が文字化けする */
export function toCsv(events: readonly ScheduleEvent[]): string {
  const rows = events.map((e) => [
    e.date,
    e.time,
    e.duration,
    TYPE_META[e.type].label,
    e.title,
    e.venue,
    e.drones,
    e.audience,
    e.notes,
    e.sample ? '見本' : '',
  ]);
  return '\uFEFF' + [CSV_HEAD, ...rows].map((r) => r.map(csvCell).join(',') + '\r\n').join('');
}

/** `20260428T100000Z` の形（協定世界時） */
function icsTime(d: Date): string {
  return d.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function icsText(s: string): string {
  return s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
}

/** 1 行は 75 バイトまで。長い行は改行と空白で折る（RFC 5545 3.1） */
function icsFold(line: string): string {
  const size = (s: string) => new TextEncoder().encode(s).length;
  let out = '';
  let bytes = 0;
  for (const ch of line) {
    const n = size(ch);
    if (bytes + n > 75) {
      out += '\r\n ';
      bytes = 1;
    }
    out += ch;
    bytes += n;
  }
  return out;
}

/** 端末のカレンダーに入れる iCalendar（RFC 5545）。時刻は協定世界時で書くので、時差のある端末でも同じ瞬間になる */
export function toIcs(e: ScheduleEvent, now: Date): string {
  const { start, end } = eventSpan(e);
  const detail = [
    TYPE_META[e.type].label,
    e.drones ? `機体 ${String(e.drones)} 機` : '',
    e.notes ?? '',
  ].filter(Boolean);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Astra Flock//Schedule//JA',
    'BEGIN:VEVENT',
    `UID:${e.id}@astra-flock`,
    `DTSTAMP:${icsTime(now)}`,
    `DTSTART:${icsTime(start)}`,
    `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(e.title)}`,
    e.venue && `LOCATION:${icsText(e.venue)}`,
    `DESCRIPTION:${icsText(detail.join('\n'))}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  return lines.map((l) => icsFold(l) + '\r\n').join('');
}

/** 担当に送る招集の文面。担当が決まっていなければ（crew が空）、担当と返事の行を省く */
export function inviteText(
  e: ScheduleEvent,
  crew: readonly (Pick<CrewMember, 'name' | 'role'> & { status: CrewStatus })[],
  today: string
): string {
  const waiting = crew.filter((c) => c.status === 'PENDING');
  return [
    `【招集】${e.title}（${TYPE_META[e.type].label}）`,
    `日時：${formatDay(e.date, today)} ${timeRange(e)}`,
    e.venue && `場所：${e.venue}`,
    e.drones && `機体：${String(e.drones)}機`,
    crew.length > 0 && `担当：${crew.map((c) => `${c.name}（${c.role}）`).join('、')}`,
    waiting.length > 0 && `返事をお願いします：${waiting.map((c) => c.name).join('、')}`,
    e.notes && `メモ：${e.notes}`,
  ]
    .filter(Boolean)
    .join('\n');
}
