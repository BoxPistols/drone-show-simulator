import { useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Icon } from '~/components/icons/Icon';
import { TYPE_META, type EventType, type ScheduleEvent } from '~/data/schedule';
import { isDateKey } from '~/hooks/dates';
import { isImeKey } from '~/hooks/ime';
import { DRONE_COUNT } from '~/lib/formations';
import { isTime } from '../scheduleStore';

const TYPES: readonly EventType[] = ['show', 'rehearsal', 'maint'];

type Draft = Record<
  'title' | 'date' | 'time' | 'duration' | 'venue' | 'drones' | 'notes',
  string
> & {
  type: EventType;
};
type Errors = Partial<Record<keyof Draft, string>>;

/** 新しい予定の、種類ごとのはじめの値（長さは分）と、欄に出す例 */
const FLIGHT = { time: '19:00', drones: String(DRONE_COUNT), title: '港の灯', venue: '港の公園' };
const START: Readonly<
  Record<EventType, Pick<Draft, 'time' | 'duration' | 'drones' | 'title' | 'venue'>>
> = {
  show: { ...FLIGHT, duration: '12' },
  rehearsal: { ...FLIGHT, duration: '30', title: '通し稽古' },
  // 整備は昼に行い、飛ばさない。対象の数は決まっていないことが多いので空にする
  maint: { time: '10:00', duration: '60', drones: '', title: '公演後の点検', venue: '格納庫' },
};

/** 種類を替える。はじめの値のまま触っていない欄は、新しい種類の値に替える */
function withType(d: Draft, type: EventType): Draft {
  const next = { ...d, type };
  for (const key of ['time', 'duration', 'drones'] as const) {
    if (d[key] === START[d.type][key]) next[key] = START[type][key];
  }
  return next;
}

function toDraft(date: string, event: ScheduleEvent | null): Draft {
  const start = START.show;
  return {
    type: event?.type ?? 'show',
    title: event?.title ?? '',
    date: event?.date ?? date,
    time: event?.time ?? start.time,
    duration: String(event?.duration ?? start.duration),
    venue: event?.venue ?? '',
    drones: event ? String(event.drones ?? '') : start.drones,
    notes: event?.notes ?? '',
  };
}

/** 数の欄は全角で打っても読めるように、半角へ揃える（打っている途中で書き換えると変換が壊れるので、保存のときに行う） */
function toHalfWidth(d: Draft): Draft {
  const half = (s: string) => s.normalize('NFKC').trim();
  return { ...d, duration: half(d.duration), drones: half(d.drones) };
}

function check(d: Draft): Errors {
  const errors: Errors = {};
  const whole = (s: string, max: number) => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= max;
  if (!d.title.trim()) errors.title = '名前を入れてください';
  if (!isDateKey(d.date)) errors.date = '日付を選んでください';
  if (!isTime(d.time)) errors.time = '時刻を選んでください';
  if (!whole(d.duration, 1440)) errors.duration = '1〜1440 分で入れてください';
  if (d.drones && !whole(d.drones, DRONE_COUNT)) {
    errors.drones = `1〜${String(DRONE_COUNT)} 機で入れてください`;
  }
  return errors;
}

interface Props {
  /** 新しい予定の、はじめの日付 */
  date: string;
  /** 編集する予定。新しく足すときは null */
  event: ScheduleEvent | null;
  onSave: (event: ScheduleEvent) => void;
  onCancel: () => void;
}

/** 予定を足す・直す欄 */
export function EventForm({ date, event, onSave, onCancel }: Props) {
  const [draft, setDraft] = useState(() => toDraft(date, event));
  const [errors, setErrors] = useState<Errors>({});
  const formRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  const set = (patch: Partial<Draft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const save = () => {
    const input = toHalfWidth(draft);
    const found = check(input);
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    onSave({
      id: event?.id ?? `own-${String(Date.now())}`,
      type: input.type,
      title: input.title.trim(),
      date: input.date,
      time: input.time,
      duration: Number(input.duration),
      venue: input.venue.trim(),
      ...(input.drones ? { drones: Number(input.drones) } : {}),
      ...(input.notes.trim() ? { notes: input.notes.trim() } : {}),
    });
  };

  // Enter だけでは保存しない。変換を確定する Enter と取り違えると、途中の内容で保存されてしまう
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !isImeKey(e.nativeEvent)) {
      e.preventDefault();
      save();
    }
  };

  const field = (
    name: Exclude<keyof Draft, 'type'>,
    label: string,
    props: React.InputHTMLAttributes<HTMLInputElement> = {},
    after?: ReactNode
  ) => {
    const error = errors[name];
    return (
      <div className={`ef-field ef-${name}`}>
        <label htmlFor={`${uid}-${name}`}>{label}</label>
        <div className="ef-input">
          <input
            id={`${uid}-${name}`}
            name={name}
            className="ui-input"
            value={draft[name]}
            onChange={(e) => set({ [name]: e.target.value })}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? `${uid}-${name}-error` : undefined}
            autoComplete="off"
            {...props}
          />
          {after}
        </div>
        {error && (
          <p id={`${uid}-${name}-error`} className="ef-error">
            <Icon name="warning" size={16} />
            {error}
          </p>
        )}
      </div>
    );
  };

  return (
    <div ref={formRef} className="ef" role="presentation" onKeyDown={onKeyDown}>
      <h2>{event ? '予定を直す' : '予定を追加'}</h2>
      <div className="ui-seg" role="radiogroup" aria-label="種類">
        {TYPES.map((t) => (
          <label key={t}>
            <input
              type="radio"
              name={`${uid}-type`}
              checked={draft.type === t}
              onChange={() => (event ? set({ type: t }) : setDraft((prev) => withType(prev, t)))}
            />
            <Icon name={TYPE_META[t].icon} size={18} />
            {TYPE_META[t].label}
          </label>
        ))}
      </div>
      {field('title', '名前', { placeholder: `例 ${START[draft.type].title}`, maxLength: 60 })}
      <div className="ef-row">
        {field('date', '日付', { type: 'date' })}
        {field('time', '開始', { type: 'time' })}
        {field('duration', '長さ', { inputMode: 'numeric' }, <span className="unit">分</span>)}
      </div>
      <div className="ef-row">
        {field('venue', '場所', { placeholder: `例 ${START[draft.type].venue}`, maxLength: 60 })}
        {field('drones', '機体の数', { inputMode: 'numeric' }, <span className="unit">機</span>)}
      </div>
      {field('notes', 'メモ', { maxLength: 200 })}
      <p className="ef-hint">Enter は文字の変換に使うので、保存は ⌘ / Ctrl + Enter です。</p>
      <div className="ef-actions">
        <button type="button" className="ui-btn" onClick={onCancel}>
          やめる
        </button>
        <button type="button" className="ui-btn primary" onClick={save}>
          <Icon name="check" />
          保存
        </button>
      </div>
    </div>
  );
}
