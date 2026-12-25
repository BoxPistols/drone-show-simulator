import { Icon } from '~/components/icons/Icon';
import { CREW, type CrewStatus, type ScheduleEvent } from '~/data/schedule';
import { useToast } from '~/hooks/useToast';
import { inviteText } from '../exports';
import { crewStatus } from '../scheduleStore';

interface Props {
  event: ScheduleEvent;
  today: string;
  saved: Readonly<Record<string, CrewStatus>> | undefined;
  onChange: (name: string, status: CrewStatus) => void;
}

/**
 * 当日の担当。名前は架空なので、見本の予定にだけ出す（自分で足した予定では、招集の文面だけを作る）。
 * 返事は押すたびに切り替わり、予定ごとに保存する
 */
export function CrewList({ event, today, saved, onChange }: Props) {
  const { show: showToast } = useToast();
  const crew = event.sample
    ? CREW.map((c) => ({ ...c, status: crewStatus(event, c, today, saved?.[c.name]) }))
    : [];
  const joined = crew.filter((c) => c.status === 'CONFIRMED').length;

  const copyInvite = () => {
    const text = inviteText(event, crew, today);
    // http で開いたときなど、クリップボードを使えない環境がある
    const copied = navigator.clipboard?.writeText(text) ?? Promise.reject(new Error('使えません'));
    copied.then(
      () => showToast('招集の文面をコピーしました'),
      () => showToast('コピーできませんでした。ブラウザーの設定を確かめてください')
    );
  };

  const copyButton = (
    <button type="button" className="ui-btn sc-wide" onClick={copyInvite}>
      <Icon name="copy" />
      招集の文面をコピー
    </button>
  );
  if (crew.length === 0) return <section>{copyButton}</section>;

  return (
    <section>
      <h4>
        担当（見本）
        <span className="sc-count">
          {joined} / {crew.length} 名が参加
        </span>
      </h4>
      <ul className="sc-crew">
        {crew.map((c) => {
          const on = c.status === 'CONFIRMED';
          return (
            <li key={c.name}>
              <span>
                {c.name}
                <span className="sc-role">{c.role}</span>
              </span>
              <button
                type="button"
                className={on ? 'sc-reply on' : 'sc-reply'}
                aria-label={`${c.name}：${on ? '参加' : '返事待ち'}`}
                title={on ? '押すと返事待ちに戻す' : '押すと参加にする'}
                onClick={() => onChange(c.name, on ? 'PENDING' : 'CONFIRMED')}
              >
                <Icon name={on ? 'check' : 'clock'} size={16} />
                {on ? '参加' : '返事待ち'}
              </button>
            </li>
          );
        })}
      </ul>
      {copyButton}
    </section>
  );
}
