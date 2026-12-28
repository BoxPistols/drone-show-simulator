import { useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import { TYPE_META, type EventType, type ScheduleEvent } from '~/data/schedule';
import { addDays, formatDay, noonOf } from '~/hooks/dates';
import { monthOf, monthWeeks, sameDayIn } from '../month';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'] as const;
const TYPES: readonly EventType[] = ['show', 'rehearsal', 'maint'];

interface Props {
  /** 表示する月（YYYY-MM） */
  month: string;
  /** 選んでいる日（YYYY-MM-DD） */
  selectedDate: string;
  todayKey: string;
  /** 日付 → その日の予定（時刻の早い順） */
  events: ReadonlyMap<string, readonly ScheduleEvent[]>;
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
  onSelect: (key: string) => void;
}

/** 矢印で動いた先の日付。動かすキーでなければ null */
function nextDate(key: string, date: string): string | null {
  const dow = noonOf(date).getDay();
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1);
    case 'ArrowRight':
      return addDays(date, 1);
    case 'ArrowUp':
      return addDays(date, -7);
    case 'ArrowDown':
      return addDays(date, 7);
    case 'Home':
      return addDays(date, -dow);
    case 'End':
      return addDays(date, 6 - dow);
    case 'PageUp':
      return sameDayIn(date, -1);
    case 'PageDown':
      return sameDayIn(date, 1);
    default:
      return null;
  }
}

/** 月の表。タブで止まるのは 1 日だけで、中は矢印で動く（動いた先の日の予定がそのまま横に出る） */
export function Calendar({
  month,
  selectedDate,
  todayKey,
  events,
  onPrev,
  onToday,
  onNext,
  onSelect,
}: Props) {
  const weeks = useMemo(() => monthWeeks(month), [month]);
  const [year, monthNumber] = month.split('-').map(Number);
  const gridRef = useRef<HTMLDivElement>(null);
  const movedByKey = useRef(false);

  // 表示中の月に選んだ日が無いときは、1 日で止まる
  const shown = weeks.some((w) => w.includes(selectedDate));
  const tabStop = shown ? selectedDate : `${month}-01`;

  // 矢印で月をまたぐと表が作り直されるので、描き終わってからフォーカスを移す
  useEffect(() => {
    if (!movedByKey.current) return;
    movedByKey.current = false;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${selectedDate}"]`)?.focus();
  }, [selectedDate]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !(e.target instanceof HTMLElement)) return;
    const from = e.target.dataset.date;
    const next = from ? nextDate(e.key, from) : null;
    if (!next) return;
    e.preventDefault();
    movedByKey.current = true;
    onSelect(next);
  };

  const cellLabel = (key: string) =>
    [
      formatDay(key, todayKey),
      key === todayKey && '今日',
      ...(events.get(key) ?? []).map((e) => `${TYPE_META[e.type].label} ${e.title} ${e.time}`),
    ]
      .filter(Boolean)
      .join('、');

  return (
    <section className="sc-cal" aria-label="カレンダー">
      <div className="cal-nav">
        <h2 aria-live="polite">
          {year}年 {monthNumber}月
        </h2>
        <button type="button" className="ui-icon-btn" onClick={onPrev} aria-label="前の月">
          <Icon name="prev" />
        </button>
        <button type="button" className="ui-icon-btn" onClick={onNext} aria-label="次の月">
          <Icon name="next" />
        </button>
        <button type="button" className="ui-btn" onClick={onToday}>
          今日
        </button>
        <ul className="cal-legend" aria-label="印の意味">
          {TYPES.map((t) => (
            <li key={t} className={t}>
              <Icon name={TYPE_META[t].icon} size={16} />
              {TYPE_META[t].label}
            </li>
          ))}
        </ul>
      </div>

      <div
        ref={gridRef}
        className="cal-grid"
        role="grid"
        aria-label="日付グリッド"
        tabIndex={-1}
        onKeyDown={onKeyDown}
      >
        <div role="row" className="cal-row cal-dows">
          {WEEKDAYS.map((d) => (
            <div key={d} role="columnheader">
              {d}
            </div>
          ))}
        </div>
        {weeks.map((week) => (
          <div role="row" className="cal-row" key={week[0]}>
            {week.map((key) => {
              const list = events.get(key) ?? [];
              return (
                <button
                  key={key}
                  type="button"
                  role="gridcell"
                  data-date={key}
                  className={monthOf(key) === month ? 'cal-cell' : 'cal-cell other'}
                  tabIndex={key === tabStop ? 0 : -1}
                  aria-selected={key === selectedDate}
                  aria-current={key === todayKey ? 'date' : undefined}
                  aria-label={cellLabel(key)}
                  onClick={() => onSelect(key)}
                >
                  <span className="cal-day">{Number(key.slice(8))}</span>
                  {list.slice(0, 2).map((e) => (
                    <span key={e.id} className={`cal-ev ${e.type}`}>
                      <Icon name={TYPE_META[e.type].icon} size={14} />
                      <span className="cal-time">{e.time}</span>
                      <span className="cal-title">{e.title}</span>
                    </span>
                  ))}
                  {list.length > 2 && <span className="cal-more">ほか{list.length - 2}件</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}
