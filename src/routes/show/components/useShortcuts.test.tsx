import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useShortcuts } from './useShortcuts';

function Page({ soft, run }: { soft: boolean; run: (c: unknown) => void }) {
  useShortcuts({ actCount: 9, isSoftFocus: () => soft, run });
  return <button type="button">再生</button>;
}

describe('useShortcuts', () => {
  it('leaves Space to a button focused by the keyboard', () => {
    const run = vi.fn();
    render(<Page soft={false} run={run} />);
    const button = screen.getByRole('button');
    button.focus();
    // 既定の動作（ボタンを押す）を止めない
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('takes Space from a button that was only clicked, and lets go of its focus', () => {
    const run = vi.fn();
    render(<Page soft run={run} />);
    const button = screen.getByRole('button');
    button.focus();
    expect(fireEvent.keyDown(button, { key: ' ' })).toBe(false);
    expect(run).toHaveBeenCalledWith('play');
    // キーを離したときに、同じ Space でボタンがもう一度押されないように
    expect(document.body).toHaveFocus();
  });

  it('stops the page from scrolling on the keys it uses, and nothing else', () => {
    const run = vi.fn();
    render(<Page soft={false} run={run} />);
    expect(fireEvent.keyDown(document.body, { key: 'ArrowLeft' })).toBe(false);
    expect(fireEvent.keyDown(document.body, { key: 'ArrowDown' })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'Tab' })).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
