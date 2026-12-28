import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { ReactNode } from 'react';
import { isImeKey } from '~/hooks/ime';
import { useFocusTrap } from '~/hooks/useFocusTrap';

interface Props {
  /** Controlled open state. */
  open: boolean;
  /** Called on Esc, backdrop click, or close button. */
  onClose: () => void;
  /** Accessible label for the dialog (used as `aria-label`). */
  label: string;
  /** 外側を押したら閉じるか。入力欄のあるダイアログでは false にする（押し間違いで書いた内容が消えるため） */
  closeOnBackdrop?: boolean;
  children: ReactNode;
  /** Override the portal target (defaults to document.body). */
  container?: HTMLElement;
}

/**
 * Accessible dialog with focus trap, Esc-to-close, backdrop click, and
 * portal rendering so it escapes any parent `overflow: hidden`.
 *
 * The backdrop has `role="presentation"` and the dialog itself has
 * `role="dialog"` + `aria-modal="true"`. Closing restores focus to the
 * previously-active element via useFocusTrap.
 */
export function Modal({
  open,
  onClose,
  label,
  closeOnBackdrop = true,
  children,
  container,
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // 変換を取り消す Esc では閉じない（入力の途中の内容が消えてしまう）
      if (e.key === 'Escape' && !isImeKey(e)) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // Body scroll lock while modal is open
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  if (!open) return null;

  const target = container ?? document.body;
  return createPortal(
    <div
      role="presentation"
      className="ui-modal-scrim"
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={label} className="ui-modal">
        {children}
      </div>
    </div>,
    target
  );
}
