import { Fragment, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';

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

/**
 * ボタンから開くメニュー。開くと最初の項目へ、閉じると開いたボタンへフォーカスを移す。
 * 矢印・Home・End で項目を移り、Esc・外側を押す・Tab で閉じる。
 */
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
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    // 画面の下に切れる位置で開いたら、全部が見える所まで送る（携帯の「追加」など）
    menuRef.current?.scrollIntoView({ block: 'nearest' });
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]'));
    const at = list.indexOf(document.activeElement as HTMLElement);
    const n = list.length;
    const to = (i: number) => (i + n) % n;
    const moves: Record<string, number> = {
      ArrowDown: to(at + columns),
      ArrowUp: to(at - columns),
      Home: 0,
      End: n - 1,
      ...(columns > 1 ? { ArrowRight: to(at + 1), ArrowLeft: to(at - 1) } : {}),
    };
    const next = moves[e.key];
    if (next !== undefined) {
      e.preventDefault();
      list[next]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div className={`ch-menu ${className}`} ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className={buttonClass}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={buttonLabel}
        title={buttonTitle}
        onClick={() => setOpen((v) => !v)}
      >
        {button}
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="ch-menu-list"
          role="menu"
          tabIndex={-1}
          aria-label={menuLabel}
          onKeyDown={onKeyDown}
        >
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
