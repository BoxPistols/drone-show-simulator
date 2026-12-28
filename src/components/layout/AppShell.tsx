import { Outlet, useLocation } from 'react-router-dom';
import { usePageTitle } from '~/hooks/usePageTitle';
import { NavBar } from './NavBar';
import { NAV_ITEMS } from './navItems';

/**
 * 機体・振付・運航の共通の枠：上のメニューと、その下の本文。
 * 観賞ページは画面全体を舞台に使うので FullscreenLayout を使う。
 * 本文の <main> は各ページが 1 つずつ持つ（ここで重ねて付けない）。
 */
export function AppShell() {
  // 末尾に / が付いた URL（/fleet/）でも同じページが開くので、外してから探す
  const path = useLocation().pathname.replace(/\/$/, '');
  usePageTitle(NAV_ITEMS.find((item) => item.to === path)?.title);
  return (
    <>
      <a href="#main" className="skip-link">
        メインコンテンツへスキップ
      </a>
      <NavBar />
      <div className="ops-wrap" id="main" tabIndex={-1}>
        <Outlet />
      </div>
    </>
  );
}
