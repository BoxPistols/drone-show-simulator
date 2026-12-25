import { memo } from 'react';
import { NavLink } from 'react-router-dom';
import { BrandMark } from '~/components/icons/BrandMark';
import { Icon } from '~/components/icons/Icon';
import { NAV_ITEMS } from '~/components/layout/navItems';

/**
 * 舞台の上に重ねる上のメニュー。ほかのページのメニュー（NavBar）と同じ位置・同じ並びにして、
 * ページを移っても押す場所が動かないようにする。地の色だけを舞台用の暗がりに替える（show.css）。
 */
export const ChromeTop = memo(function ChromeTop() {
  return (
    <header className="app-nav show-menu show-fade">
      <span className="nav-brand">
        <span className="nav-mark">
          <BrandMark size={18} />
        </span>
        <span className="nav-brand-text">星群</span>
      </span>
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
    </header>
  );
});
