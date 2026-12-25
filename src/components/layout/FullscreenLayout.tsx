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
      <a href="#main" className="skip-link">
        メインコンテンツへスキップ
      </a>
      <main id="main">
        <Outlet />
      </main>
    </>
  );
}
