import { useEffect } from 'react';

const FOCUSABLE = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

const isRadio = (el: Element): el is HTMLInputElement =>
  el instanceof HTMLInputElement && el.type === 'radio';

/** タブで止まる物を順に集める。ラジオボタンは、同じ組で選んでいる 1 つにしか止まらない */
function tabStops(container: HTMLElement): HTMLElement[] {
  const list = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => !el.hasAttribute('aria-hidden')
  );
  const chosen = new Set(list.filter(isRadio).flatMap((el) => (el.checked ? el.name : [])));
  return list.filter((el) => !isRadio(el) || el.checked || !chosen.has(el.name));
}

/**
 * Trap Tab focus inside `container` while `enabled` is true.
 * On enable, focuses the first focusable element. On disable, restores focus
 * to the element that was active before activation.
 *
 * Esc handling and scroll lock are intentionally left to the caller — modals
 * tend to want different behaviors and this hook stays single-purpose.
 */
export function useFocusTrap(
  containerRef: React.RefObject<HTMLElement | null>,
  enabled: boolean
): void {
  useEffect(() => {
    if (!enabled) return;
    const container = containerRef.current;
    if (!container) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    tabStops(container)[0]?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = tabStops(container);
      if (list.length === 0) return;
      const first = list[0]!;
      const last = list[list.length - 1]!;
      const active = document.activeElement;
      if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    container.addEventListener('keydown', onKey);
    return () => {
      container.removeEventListener('keydown', onKey);
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
    };
  }, [enabled, containerRef]);
}
