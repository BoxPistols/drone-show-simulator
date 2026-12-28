import { Link } from 'react-router-dom';
import { Icon } from '~/components/icons/Icon';
import { NAV_ITEMS } from '~/components/layout/navItems';
import { usePageTitle } from '~/hooks/usePageTitle';

export function NotFoundPage() {
  usePageTitle('見つかりません');
  return (
    <main className="ui-notice">
      <p>404 — Not Found</p>
      <h1>見つかりません</h1>
      <p>ページが移動したか、URL が違う可能性があります。</p>
      <div className="ui-notice-links">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={item.to === '/' ? 'ui-btn primary' : 'ui-btn'}
          >
            <Icon name={item.icon} />
            {item.to === '/' ? '観賞へ戻る' : item.label}
          </Link>
        ))}
      </div>
    </main>
  );
}
