import type { CSSProperties } from 'react';
import type { useMenu } from '~/hooks/useMenu';
import type { ComputedFormation } from '~/types/formations';
import { fmtTime } from '../utils';

interface Props {
  formations: readonly ComputedFormation[];
  currentIndex: number;
  /** 並べる列の数。useMenu に渡した数と同じにする（矢印キーの動く先が変わる） */
  columns: number;
  menu: ReturnType<typeof useMenu>;
  onSeek: (i: number) => void;
}

/**
 * 演目の一覧。操作欄の演目名を押すと、操作欄のすぐ上に開く。
 * 帯を出せない背の低い画面でも、見たい演目をここから直接選べる。
 */
export function ActList({ formations, currentIndex, columns, menu, onSeek }: Props) {
  return (
    <>
      {/* 舞台を押して閉じたときに、そこにいる機体へ乗ってしまわないよう、開いている間は舞台を覆う */}
      <div className="act-cover" />
      <div
        {...menu.menuProps}
        className="act-list"
        aria-label="演目の一覧"
        style={{ '--cols': columns } as CSSProperties}
      >
        {formations.map((f, i) => (
          <button
            key={f.id}
            type="button"
            role="menuitemradio"
            aria-checked={i === currentIndex}
            tabIndex={-1}
            onClick={() => {
              menu.close(true);
              onSeek(i);
            }}
          >
            <b>{i + 1}</b>
            {f.jp}
            <span className="act-start">
              <span className="show-vh">、始まりは </span>
              {fmtTime(f.start)}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
