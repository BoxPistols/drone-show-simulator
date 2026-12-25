import { Link, NavLink } from 'react-router-dom';
import { BrandMark } from '~/components/icons/BrandMark';
import { Icon } from '~/components/icons/Icon';
import { NAV_ITEMS } from './navItems';
import { ThemeMenu } from './ThemeMenu';

/**
 * 機体・振付・運航の上のメニュー。今いるページは NavLink が判定する（aria-current="page" も付く）。
 * 観賞ページは舞台の上に自前のメニューを重ねるので、これを使わない。
 */
export function NavBar() {
  return (
    <header className="app-nav">
      <Link to="/" className="nav-brand" aria-label="星群（観賞ページへ）">
        <span className="nav-mark">
          <BrandMark size={18} />
        </span>
        <span className="nav-brand-text">星群</span>
      </Link>
      <nav className="nav-items" aria-label="プライマリナビゲーション">
        {NAV_ITEMS.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
      <ThemeMenu />
    </header>
  );
}
