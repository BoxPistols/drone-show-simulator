import { Icon } from '~/components/icons/Icon';
import type { DroneStatus } from '~/lib/fleet';
import { STATUS_LOOK } from '../status';

/** 機体の状態。形の違う絵と文字を必ず一緒に出す */
export function StatusTag({ status }: { status: DroneStatus }) {
  const look = STATUS_LOOK[status];
  return (
    <span className={`ui-tag ${look.tone}`}>
      <Icon name={look.icon} size={16} />
      {look.label}
    </span>
  );
}
