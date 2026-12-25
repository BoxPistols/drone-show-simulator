import { forwardRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'ghost' | 'danger' | 'icon';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary は 1 画面に 1 つだけ。icon は絵だけのボタン（aria-label を必ず付ける） */
  variant?: ButtonVariant;
  children: ReactNode;
}

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'ui-btn primary',
  ghost: 'ui-btn',
  danger: 'ui-btn danger',
  icon: 'ui-icon-btn',
};

/** 共通のボタン。見た目は styles/controls.css */
export const Button = forwardRef<HTMLButtonElement, Props>(function Button(
  { variant = 'ghost', className, type = 'button', children, ...rest },
  ref
) {
  const cls = [VARIANT_CLASS[variant], className].filter(Boolean).join(' ');
  return (
    <button ref={ref} type={type} className={cls} {...rest}>
      {children}
    </button>
  );
});
