import type { CameraMode } from '../types';
import type { ShowIconName } from './ShowIcon';

/** 視点の呼び名と、いま何ができるかの 1 行。操作欄と設定で同じ言葉を使う */
export const VIEWS: Readonly<
  Record<CameraMode, { label: string; icon: ShowIconName | 'drone'; hint: string }>
> = {
  orbit: {
    label: '観客席',
    icon: 'seat',
    hint: 'ドラッグで回転、ホイールか 2 本指で拡大',
  },
  drone: {
    label: '機体目線',
    icon: 'drone',
    hint: '選んだ機体からの眺め。ドラッグで見回し',
  },
  fly: { label: '一周', icon: 'orbit', hint: '編隊のまわりを自動で一周' },
};
