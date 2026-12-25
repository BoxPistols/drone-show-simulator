import { memo, useEffect, useMemo, useState } from 'react';
import { FORMATIONS } from '~/lib/formations';
import { buildViews, placesOf, readyViews, VIEW_BOX } from '../formationView';

/** 詳細の欄を先に描かせるために待つ時間（ミリ秒） */
const AFTER_PAINT = 50;

/** 全機の点。機体を選び直しても変わらないので描き直さない */
const Dots = memo(function Dots({ path }: { path: string }) {
  return <path className="fp-dots" d={path} />;
});

/** 9 演目それぞれで、この機体が受け持つ場所 */
export function FormationPlaces({ slot }: { slot: number }) {
  // 座標の計算は最初の 1 回だけ重い。押した直後に固まらないよう、枠だけ先に出して中身は後から入れる
  const [views, setViews] = useState(readyViews);
  useEffect(() => {
    if (views) return;
    const timer = setTimeout(() => setViews(buildViews()), AFTER_PAINT);
    return () => clearTimeout(timer);
  }, [views]);
  const places = useMemo(() => (views ? placesOf(slot) : null), [views, slot]);

  return (
    <ol className="fp-list" aria-busy={!views}>
      {FORMATIONS.map((f, i) => {
        const place = places?.[i];
        return (
          <li key={f.id}>
            <svg viewBox={VIEW_BOX} aria-hidden="true">
              {views && <Dots path={views[i]!.path} />}
              {place && <circle className="fp-self" cx={place.x} cy={place.y} r="6" />}
            </svg>
            <span className="fp-name">{f.jp}</span>
            <span className="fp-alt">
              高さ {place ? place.altitude : '…'}
              <span className="u">m</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
