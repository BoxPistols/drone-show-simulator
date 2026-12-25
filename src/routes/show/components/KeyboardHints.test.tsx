import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KeyboardHints } from './KeyboardHints';

describe('<KeyboardHints>', () => {
  it('lists stage gestures and keys, including the one that hides the controls', () => {
    render(<KeyboardHints open onClose={vi.fn()} />);
    const dialog = screen.getByRole('dialog', { name: 'キーボードショートカット' });
    expect(dialog).toHaveTextContent('操作欄を隠す / 出す');
    expect(dialog).toHaveTextContent('ドラッグ');
    // ドラッグとホイールでできることは、キーだけでもできる
    expect(dialog).toHaveTextContent('Shift ＋ 矢印');
    // 回した向きを戻す方法は、指とキーの両方を書く
    expect(within(dialog).getAllByText('演目の正面へ戻る')).toHaveLength(2);
  });

  it('keeps keys away from the stage while reading, and closes with ?', () => {
    const seen: string[] = [];
    const onKey = (e: KeyboardEvent) => seen.push(e.key);
    window.addEventListener('keydown', onKey);
    const onClose = vi.fn();
    render(<KeyboardHints open onClose={onClose} />);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: ' ' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: '?' });
    window.removeEventListener('keydown', onKey);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
  });

  it('closes from its button and stays closed until opened', () => {
    const onClose = vi.fn();
    const { rerender } = render(<KeyboardHints open onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    expect(onClose).toHaveBeenCalled();
    rerender(<KeyboardHints open={false} onClose={onClose} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
