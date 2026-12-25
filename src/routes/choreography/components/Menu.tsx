import { Fragment, useEffect } from 'react';
import type { ReactNode } from 'react';
import { useMenu } from '~/hooks/useMenu';

export interface MenuItem {
  id: string;
  content: ReactNode;
  onSelect: () => void;
  /** 前の項目との間に仕切りを入れる */
  separated?: boolean;
}

interface Props {
  /** 開くボタンの中身と見た目 */
  button: ReactNode;
  buttonClass: string;
  /** 絵だけのボタンのときの名前 */
  buttonLabel?: string;
  buttonTitle?: string;
  menuLabel: string;
  items: readonly MenuItem[];
  className?: string;
  /** 項目を並べる列の数。上下キーは 1 行ずつ、2 列以上なら左右キーで 1 つずつ動く */
  columns?: number;
}

/** ボタンから開くメニュー。キーとフォーカスの動きは useMenu が持つ */
export function Menu({
  button,
  buttonClass,
  buttonLabel,
  buttonTitle,
  menuLabel,
  items,
  className = '',
  columns = 1,
}: Props) {
  const { open, close, menuRef, buttonProps, menuProps } = useMenu({ columns });

  // 画面の下に切れる位置で開いたら、全部が見える所まで送る（携帯の「追加」など）
  useEffect(() => {
    if (open) menuRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open, menuRef]);

  return (
    <div className={`ch-menu ${className}`}>
      <button
        {...buttonProps}
        type="button"
        className={buttonClass}
        aria-label={buttonLabel}
        title={buttonTitle}
      >
        {button}
      </button>
      {open && (
        <div {...menuProps} className="ch-menu-list" aria-label={menuLabel}>
          {items.map((item) => (
            <Fragment key={item.id}>
              {item.separated && <hr />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => {
                  // 先にボタンへ戻しておくと、続けて開くダイアログが閉じたときの戻り先が残る
                  close(true);
                  item.onSelect();
                }}
              >
                {item.content}
              </button>
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
