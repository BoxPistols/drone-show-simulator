import { Icon } from '~/components/icons/Icon';
import { CHECKLIST, type ScheduleEvent } from '~/data/schedule';
import { checkState } from '../scheduleStore';

interface Props {
  event: ScheduleEvent;
  today: string;
  saved: Readonly<Record<string, boolean>> | undefined;
  onChange: (itemId: string, done: boolean) => void;
}

function shortDate(key: string): string {
  const [, m, d] = key.split('-').map(Number);
  return `${String(m)}/${String(d)}`;
}

/** 当日までの確認。印を付けた内容は予定ごとに保存する */
export function Checklist({ event, today, saved, onChange }: Props) {
  const items = CHECKLIST.filter((c) => c.types.includes(event.type)).map((item) => ({
    item,
    ...checkState(event, item, today, saved?.[item.id]),
  }));
  const done = items.filter((i) => i.done).length;
  return (
    <section>
      <h4>
        当日までの確認
        <span className="sc-count">
          {done} / {items.length} 済み
        </span>
      </h4>
      <ul className="sc-checks">
        {items.map(({ item, done: isDone, due, late }) => (
          <li key={item.id}>
            <label>
              <input
                type="checkbox"
                checked={isDone}
                onChange={(e) => onChange(item.id, e.target.checked)}
              />
              <span>{item.label}</span>
            </label>
            {!isDone && (
              <span className={late ? 'sc-due late' : 'sc-due'}>
                {late && <Icon name="warning" size={16} />}
                {shortDate(due)}まで
                {late && '（過ぎています）'}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
