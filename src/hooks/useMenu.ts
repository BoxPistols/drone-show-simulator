import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';

/** 項目は button にし、role を menuitem か menuitemradio にする */
const ITEMS = '[role^="menuitem"]';

interface Options {
  /** 項目を並べる列の数。上下キーは 1 行ずつ、2 列以上なら左右キーで 1 つずつ動く */
  columns?: number;
}

/**
 * ボタンから開くメニューの動き。見た目は持たない。
 * 開くと、選んである項目（無ければ最初の項目）へフォーカスを移し、矢印・Home・End で項目を移る。
 * Esc で閉じると開いたボタンへ戻り、外側を押すか、フォーカスがほかへ移っても閉じる。
 */
export function useMenu({ columns = 1 }: Options = {}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const checked = menu?.querySelector<HTMLElement>('[aria-checked="true"]');
    (checked ?? menu?.querySelector<HTMLElement>(ITEMS))?.focus();
    const onPointerDown = (e: PointerEvent) => {
      const { target } = e;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target) || buttonRef.current?.contains(target)) return;
      // フォーカスのある項目がそのまま消えると、外れたことがどこにも伝わらない
      const active = document.activeElement;
      if (active instanceof HTMLElement && menuRef.current?.contains(active)) active.blur();
      setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(ITEMS));
    const at = items.indexOf(document.activeElement as HTMLElement);
    const n = items.length;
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
      items[next]?.focus();
    } else if (e.key === 'Escape') {
      // 後ろのページの Esc（設定を閉じるなど）まで一緒に効かないようにする
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  // ほかの物が開いてフォーカスを取っていったとき（キーで設定を開いたなど）に、開いたまま残さない。
  // relatedTarget が無いのは、別の窓へ切り替えたときなどなので、閉じない
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    const next = e.relatedTarget;
    if (!(next instanceof Node)) return;
    if (e.currentTarget.contains(next) || buttonRef.current?.contains(next)) return;
    close(false);
  };

  return {
    open,
    close,
    menuRef,
    buttonProps: {
      ref: buttonRef,
      'aria-haspopup': 'menu',
      'aria-expanded': open,
      'aria-controls': open ? id : undefined,
      onClick: () => setOpen((v) => !v),
    },
    menuProps: { ref: menuRef, id, role: 'menu', tabIndex: -1, onKeyDown, onBlur },
  } as const;
}
