import type { IconName } from '~/components/icons/Icon';

export interface NavItem {
  to: string;
  label: string;
  icon: IconName;
  /** ブラウザーのタブに出す名前。観賞ページは index.html の題名をそのまま使う */
  title?: string;
}

/** 4 つのページ。上のメニューとタブの題名はここから作る */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: '観賞', icon: 'eye' },
  { to: '/fleet', label: '機体', icon: 'drone', title: '機体管理' },
  { to: '/choreography', label: '振付', icon: 'route', title: '振付エディタ' },
  { to: '/schedule', label: '運航', icon: 'calendar', title: '運航スケジュール' },
];
