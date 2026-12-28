import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '~/components/icons/Icon';
import { TYPE_META, type CrewStatus, type ScheduleEvent } from '~/data/schedule';
import { saveFile } from '~/hooks/download';
import { timeRange, toIcs } from '../exports';
import { Checklist } from './Checklist';
import { CrewList } from './CrewList';

const TONE = { show: 'accent', rehearsal: 'violet', maint: '' } as const;

interface Props {
  event: ScheduleEvent;
  today: string;
  /** 飛ばせる機体の数（整備中を除く） */
  flyable: number;
  checks: Readonly<Record<string, boolean>> | undefined;
  crew: Readonly<Record<string, CrewStatus>> | undefined;
  onCheck: (itemId: string, done: boolean) => void;
  onCrew: (name: string, status: CrewStatus) => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** 1 件の予定の中身 */
export function EventDetail({
  event,
  today,
  flyable,
  checks,
  crew,
  onCheck,
  onCrew,
  onEdit,
  onDelete,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const meta = TYPE_META[event.type];
  const upcoming = event.date >= today;
  // 整備では飛ばさないので、飛ばせる数とは比べない
  const flies = event.type !== 'maint';
  const short = flies ? Math.max(0, (event.drones ?? 0) - flyable) : 0;

  return (
    <article className="sc-event" aria-labelledby="sc-event-title">
      <div className="sc-tags">
        <span className={`ui-tag ${TONE[event.type]}`}>
          <Icon name={meta.icon} size={16} />
          {meta.label}
        </span>
        {event.sample && <span className="sc-sample-mark">見本の予定</span>}
      </div>
      <h3 id="sc-event-title" className="sc-title">
        {event.title}
      </h3>
      <ul className="sc-facts">
        <li>
          <Icon name="clock" size={18} />
          {timeRange(event)}
          <span className="sub">{event.duration}分</span>
        </li>
        {event.venue && (
          <li>
            <Icon name="pin" size={18} />
            {event.venue}
          </li>
        )}
        {event.drones !== undefined && (
          <li>
            <Icon name="drone" size={18} />
            {event.drones}機を{flies ? '使う' : '点検'}
            {/* 足りないときは、下の知らせに不足の数が出る */}
            {upcoming && flies && short === 0 && (
              <span className="sub">飛ばせるのは {flyable}機</span>
            )}
          </li>
        )}
        {event.audience !== undefined && (
          <li>
            <Icon name="eye" size={18} />
            来場の見込み {event.audience.toLocaleString('ja-JP')}人
          </li>
        )}
      </ul>
      {event.notes && <p className="sc-notes">{event.notes}</p>}

      {upcoming && short > 0 && (
        <p className="sc-alert">
          <Icon name="warning" size={18} />
          <span>
            整備中のため {short}機足りません。
            <Link to="/fleet?filter=maint">整備中の機体を見る</Link>
          </span>
        </p>
      )}

      <div className="sc-links">
        {!flies ? (
          <Link className="ui-btn" to="/fleet?filter=maint">
            <Icon name="wrench" />
            整備中の機体を見る
          </Link>
        ) : (
          <Link className="ui-btn" to="/">
            <Icon name="eye" />
            演目を観賞ページで見る
          </Link>
        )}
        <button
          type="button"
          className="ui-btn"
          onClick={() =>
            saveFile(`${event.date}-${meta.label}.ics`, toIcs(event, new Date()), 'text/calendar')
          }
        >
          <Icon name="calendar" />
          端末のカレンダーに入れる
        </button>
      </div>

      <Checklist event={event} today={today} saved={checks} onChange={onCheck} />
      <CrewList event={event} today={today} saved={crew} onChange={onCrew} />

      {!event.sample && (
        <div className="sc-own" role="group" aria-label="この予定の操作">
          {confirming ? (
            <>
              <button type="button" className="ui-btn danger" onClick={onDelete}>
                <Icon name="trash" />
                本当に削除する
              </button>
              <button type="button" className="ui-btn" onClick={() => setConfirming(false)}>
                やめる
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ui-btn" onClick={onEdit}>
                <Icon name="pencil" />
                編集
              </button>
              <button type="button" className="ui-btn" onClick={() => setConfirming(true)}>
                <Icon name="trash" />
                削除
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
