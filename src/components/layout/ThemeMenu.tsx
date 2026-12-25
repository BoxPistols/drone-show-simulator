import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon, type IconName } from '~/components/icons/Icon';
import type { ThemeChoice } from '~/hooks/theme';
import { useTheme } from '~/hooks/useTheme';

const CHOICES: readonly { value: ThemeChoice; label: string; icon: IconName }[] = [
  { value: 'light', label: '明るい', icon: 'sun' },
  { value: 'dark', label: '暗い', icon: 'moon' },
  { value: 'system', label: '端末に合わせる', icon: 'display' },
];

/** 画面の明暗を選ぶ。ボタンの絵は、いま選んでいるものを示す */
export function ThemeMenu() {
  const { choice, setChoice } = useTheme();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const current = CHOICES.find((c) => c.value === choice) ?? CHOICES[2]!;

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }, []);

  // 開いたら、いま選んでいる項目へフォーカスを移す
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !rootRef.current?.contains(e.target)) close(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, close]);

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role]'));
    const at = items.indexOf(document.activeElement as HTMLElement);
    const move: Record<string, number> = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: (at - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    };
    const next = move[e.key];
    if (next !== undefined) {
      e.preventDefault();
      items[next]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div className="theme-menu" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="ui-icon-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`画面の明るさ：${current.label}`}
        title={`画面の明るさ：${current.label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name={current.icon} />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          className="theme-menu-list"
          role="menu"
          tabIndex={-1}
          aria-label="画面の明るさ"
          onKeyDown={onMenuKeyDown}
        >
          {CHOICES.map((c) => (
            <button
              key={c.value}
              type="button"
              role="menuitemradio"
              aria-checked={c.value === choice}
              tabIndex={-1}
              onClick={() => {
                setChoice(c.value);
                close(true);
              }}
            >
              <Icon name={c.icon} />
              <span>{c.label}</span>
              {c.value === choice && <Icon name="check" size={18} className="theme-menu-check" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
