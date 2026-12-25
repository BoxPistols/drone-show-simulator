import { Outlet } from 'react-router-dom';
import { usePageTitle } from '~/hooks/usePageTitle';
import { useDarkStage } from '~/hooks/useTheme';

/**
 * 観賞ページの枠。上のメニューや再生欄はページが舞台の上に自分で重ねるので、ここでは何も出さない。
 * 夜景の舞台なので、明暗の選択に関わらず暗い表示にする。
 */
export function FullscreenLayout() {
  usePageTitle();
  useDarkStage();
  return (
    <>
      {/* メニューも舞台の上（main の中）にあるので、飛び先は操作欄（TransportBar）にする */}
      <a href="#show-controls" className="skip-link">
        操作欄へスキップ
      </a>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
    </>
  );
}
