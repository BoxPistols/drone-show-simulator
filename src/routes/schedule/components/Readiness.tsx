import type { ReactNode } from 'react';
import { Icon } from '~/components/icons/Icon';
import type { ScheduleEvent } from '~/data/schedule';
import { checksOf } from '../scheduleStore';

interface Props {
  event: ScheduleEvent;
  today: string;
  /** 飛ばせる機体の数（整備中を除く） */
  flyable: number;
  checks: Readonly<Record<string, boolean>> | undefined;
}

/** 出発準備のまとめ：使う機体がそろうか、確認がどこまで済んだか。残り日数の隣に 1 行で並べる */
export function Readiness({ event, today, flyable, checks }: Props) {
  const items = checksOf(event, today, checks);
  const done = items.filter((i) => i.done).length;
  const late = items.some((i) => i.late);
  // 整備では飛ばさないので、飛ばせる数は出さない
  const drones = event.type === 'maint' ? undefined : event.drones;
  return (
    <>
      {drones !== undefined && (
        <Part tone={flyable < drones ? 'warn' : 'ok'} title="飛ばせる機体 / 使う機体">
          機体 {Math.min(flyable, drones)} / {drones}
        </Part>
      )}
      <Part
        tone={late ? 'warn' : done === items.length ? 'ok' : null}
        title={late ? '期限を過ぎた確認があります' : '済んだ確認 / 全部の確認'}
      >
        確認 {done} / {items.length}
      </Part>
    </>
  );
}

function Part({
  tone,
  title,
  children,
}: {
  tone: 'ok' | 'warn' | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <span className={tone ?? undefined} title={title}>
      {tone && <Icon name={tone === 'ok' ? 'check' : 'warning'} size={16} />}
      {children}
    </span>
  );
}
