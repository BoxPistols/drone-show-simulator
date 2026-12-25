import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { useMenu } from './useMenu';

function Page() {
  const { open, close, buttonProps, menuProps } = useMenu();
  return (
    <>
      <button {...buttonProps} type="button">
        開く
      </button>
      {open && (
        <div {...menuProps} aria-label="一覧">
          {['a', 'b', 'c'].map((id) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={id === 'b'}
              tabIndex={-1}
              onClick={() => close(true)}
            >
              {id}
            </button>
          ))}
        </div>
      )}
      <button type="button">外</button>
    </>
  );
}
const opener = () => screen.getByRole('button', { name: '開く' });

describe('useMenu', () => {
  it('選んである項目にフォーカスして開き、その前後へ矢印で動ける', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(opener());
    expect(screen.getByRole('menuitemradio', { name: 'b' })).toHaveFocus();
    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('menuitemradio', { name: 'a' })).toHaveFocus();
  });

  it('開いたボタンをもう一度押すと閉じる', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(opener());
    await user.click(opener());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(opener()).toHaveAttribute('aria-expanded', 'false');
  });

  it('ほかの物がフォーカスを取っていったら閉じ、別の窓へ移っただけなら閉じない', async () => {
    const user = userEvent.setup();
    render(<Page />);
    await user.click(opener());
    act(() => (document.activeElement as HTMLElement).blur());
    expect(screen.getByRole('menu')).toBeInTheDocument();
    act(() => screen.getByRole('menuitemradio', { name: 'a' }).focus());
    act(() => screen.getByRole('button', { name: '外' }).focus());
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    // 移った先のフォーカスは取り返さない
    expect(screen.getByRole('button', { name: '外' })).toHaveFocus();
  });
});
