import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '~/components/icons/Icon';
import { Modal } from '~/components/ui/Modal';
import { buildSampleEvents, type CrewStatus, type ScheduleEvent } from '~/data/schedule';
import { formatDay, formatDistance, isDateKey } from '~/hooks/dates';
import { saveFile } from '~/hooks/download';
import { useFleet } from '~/hooks/useFleet';
import { SAVE_FAILED, usePersistedState } from '~/hooks/usePersistedState';
import { useToast } from '~/hooks/useToast';
import { useToday } from '~/hooks/useToday';
import { useUrlState } from '~/hooks/useUrlState';
import { Calendar } from './components/Calendar';
import { EventDetail } from './components/EventDetail';
import { EventForm } from './components/EventForm';
import { Readiness } from './components/Readiness';
import { toCsv } from './exports';
import { addMonths, monthOf } from './month';
import {
  EMPTY_STORE,
  firstDay,
  groupByDate,
  isScheduleStore,
  sortEvents,
  STORE_KEY,
  type ScheduleStore,
} from './scheduleStore';
import './schedule.css';

interface UrlState {
  /** 選んだ日。まだ選んでいなければ null（いちばん近い予定の日を出す） */
  date: string | null;
}

function readUrl(params: URLSearchParams): UrlState {
  const date = params.get('date');
  return { date: isDateKey(date) ? date : null };
}

function writeUrl({ date }: UrlState): URLSearchParams {
  return new URLSearchParams(date ? { date } : {});
}

export function SchedulePage() {
  const today = useToday();
  const { show: showToast } = useToast();
  const { flyable } = useFleet(today).stats;
  const [store, setStore] = usePersistedState<ScheduleStore>(
    STORE_KEY,
    EMPTY_STORE,
    isScheduleStore
  );
  const [url, patchUrl] = useUrlState(readUrl, writeUrl);
  /** 矢印ボタンで月だけを動かしたときの月。null なら選んだ日の月 */
  const [browsing, setBrowsing] = useState<string | null>(null);
  /** 同じ日に予定が複数あるときに選んだもの */
  const [eventId, setEventId] = useState<string | null>(null);
  const [form, setForm] = useState<{ date: string; event: ScheduleEvent | null } | null>(null);

  const events = useMemo(
    () => sortEvents([...(store.hideSample ? [] : buildSampleEvents(today)), ...store.events]),
    [store.hideSample, store.events, today]
  );
  const byDate = useMemo(() => groupByDate(events), [events]);

  const date = url.date ?? firstDay(events, today);
  const month = browsing ?? monthOf(date);
  const dayEvents = byDate.get(date) ?? [];
  const event = dayEvents.find((e) => e.id === eventId) ?? dayEvents[0];

  // 別の予定に替わったら、中身を上から見せる（前の予定を途中まで送った位置のままだと、名前も時刻も見えない）
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panelRef.current) panelRef.current.scrollTop = 0;
  }, [date, event?.id]);

  const select = useCallback(
    (next: string) => {
      patchUrl({ date: next });
      setBrowsing(null);
      setEventId(null);
    },
    [patchUrl]
  );

  const prevEvent = [...events].reverse().find((e) => e.date < date);
  const nextEvent = events.find((e) => e.date > date);

  /** 変えて保存し、結果を知らせる */
  const change = (next: (prev: ScheduleStore) => ScheduleStore, done?: string) => {
    if (!setStore(next)) showToast(SAVE_FAILED);
    else if (done) showToast(done);
  };

  /** 「予定を追加」の、はじめの日付。別の月を見ているときは、見ている月の日にする */
  const newDate = monthOf(date) === month ? date : month === monthOf(today) ? today : `${month}-01`;

  const saveEvent = (saved: ScheduleEvent) => {
    change(
      (prev) => ({ ...prev, events: [...prev.events.filter((e) => e.id !== saved.id), saved] }),
      `「${saved.title}」を保存しました`
    );
    setForm(null);
    select(saved.date);
    setEventId(saved.id);
  };

  const deleteEvent = (target: ScheduleEvent) => {
    change(
      (prev) => ({ ...prev, events: prev.events.filter((e) => e.id !== target.id) }),
      `「${target.title}」を削除しました`
    );
    // 削除した後も同じ日に留まる
    select(date);
  };

  const setCheck = (id: string, item: string, done: boolean) =>
    change((prev) => ({
      ...prev,
      checks: { ...prev.checks, [id]: { ...prev.checks[id], [item]: done } },
    }));

  const setCrew = (id: string, name: string, status: CrewStatus) =>
    change((prev) => ({
      ...prev,
      crew: { ...prev.crew, [id]: { ...prev.crew[id], [name]: status } },
    }));

  const exportCsv = () => {
    saveFile(`運航予定-${today}.csv`, toCsv(events), 'text/csv');
    showToast(`予定 ${String(events.length)}件を CSV に保存しました`);
  };

  return (
    <main className="sc-main" aria-label="運航スケジュール">
      <header className="sc-head">
        <h1>運航スケジュール</h1>
        <button
          type="button"
          className="ui-btn primary"
          onClick={() => setForm({ date: newDate, event: null })}
        >
          <Icon name="plus" />
          予定を追加
        </button>
      </header>

      <div className="sc-body">
        <div className="sc-left">
          <Calendar
            month={month}
            selectedDate={date}
            todayKey={today}
            events={byDate}
            onPrev={() => setBrowsing(addMonths(month, -1))}
            onToday={() => select(today)}
            onNext={() => setBrowsing(addMonths(month, 1))}
            onSelect={select}
          />
          <div className="sc-tools">
            <label>
              <input
                type="checkbox"
                checked={!store.hideSample}
                onChange={(e) => {
                  const hideSample = !e.target.checked;
                  change((prev) => ({ ...prev, hideSample }));
                }}
              />
              見本の予定を出す
            </label>
            <button
              type="button"
              className="ui-btn"
              onClick={exportCsv}
              disabled={events.length === 0}
            >
              <Icon name="download" />
              CSV で保存
            </button>
          </div>
        </div>

        <aside ref={panelRef} className="sc-drawer" aria-label={`${formatDay(date, today)}の予定`}>
          <header className="sc-day">
            <div className="sc-day-name">
              <h2>{formatDay(date, today)}</h2>
              <p className="sc-ready">
                <span>{formatDistance(date, today)}</span>
                {event && event.date >= today && (
                  <Readiness
                    event={event}
                    today={today}
                    flyable={flyable}
                    checks={store.checks[event.id]}
                  />
                )}
              </p>
            </div>
            <button
              type="button"
              className="ui-icon-btn"
              aria-label="前の予定"
              disabled={!prevEvent}
              onClick={() => prevEvent && select(prevEvent.date)}
            >
              <Icon name="prev" />
            </button>
            <button
              type="button"
              className="ui-icon-btn"
              aria-label="次の予定"
              disabled={!nextEvent}
              onClick={() => nextEvent && select(nextEvent.date)}
            >
              <Icon name="next" />
            </button>
          </header>

          {dayEvents.length > 1 && (
            <div className="ui-seg sc-pick" role="radiogroup" aria-label="この日の予定">
              {dayEvents.map((e) => (
                <label key={e.id}>
                  <input
                    type="radio"
                    name="day-event"
                    checked={e.id === event?.id}
                    onChange={() => setEventId(e.id)}
                  />
                  <span>
                    {e.time} {e.title}
                  </span>
                </label>
              ))}
            </div>
          )}

          {event ? (
            <EventDetail
              key={event.id}
              event={event}
              today={today}
              flyable={flyable}
              checks={store.checks[event.id]}
              crew={store.crew[event.id]}
              onCheck={(item, done) => setCheck(event.id, item, done)}
              onCrew={(name, status) => setCrew(event.id, name, status)}
              onEdit={() => setForm({ date, event })}
              onDelete={() => deleteEvent(event)}
            />
          ) : (
            <div className="sc-none">
              <p>この日の予定はありません</p>
              <button
                type="button"
                className="ui-btn sc-wide"
                onClick={() => setForm({ date, event: null })}
              >
                <Icon name="plus" />
                この日に予定を追加
              </button>
              {nextEvent && (
                <button
                  type="button"
                  className="ui-btn sc-wide"
                  onClick={() => select(nextEvent.date)}
                >
                  次の予定：{formatDay(nextEvent.date, today)} {nextEvent.title}
                </button>
              )}
            </div>
          )}
        </aside>
      </div>

      <Modal
        open={form !== null}
        onClose={() => setForm(null)}
        closeOnBackdrop={false}
        label={form?.event ? '予定を直す' : '予定を追加'}
      >
        {form && (
          <EventForm
            date={form.date}
            event={form.event}
            onSave={saveEvent}
            onCancel={() => setForm(null)}
          />
        )}
      </Modal>
    </main>
  );
}
