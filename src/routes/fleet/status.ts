import type { IconName } from '~/components/icons/Icon';
import type { DroneStatus } from '~/lib/fleet';
import type { FleetFilter } from './fleetView';

export interface StatusLook {
  label: string;
  /** 状態ごとに輪郭の違う形にする（色を見分けにくい人にも区別できるように） */
  icon: IconName;
  /** controls.css の札の色。空は中立 */
  tone: '' | 'ok' | 'warn' | 'danger';
}

export const STATUS_LOOK: Readonly<Record<DroneStatus, StatusLook>> = {
  active: { label: '稼働中', icon: 'dot', tone: 'ok' },
  charging: { label: '充電中', icon: 'bolt', tone: 'warn' },
  standby: { label: '待機', icon: 'ring', tone: '' },
  maint: { label: '整備', icon: 'wrench', tone: 'danger' },
};

export const FILTER_LOOK: Readonly<Record<FleetFilter, StatusLook>> = {
  all: { label: '全て', icon: 'grid', tone: '' },
  ...STATUS_LOOK,
  low: { label: '電池わずか', icon: 'batteryLow', tone: 'danger' },
};
