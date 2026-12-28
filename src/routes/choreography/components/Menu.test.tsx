import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Menu } from './Menu';

function renderMenu(columns = 1) {
  const picked = vi.fn<(id: string) => void>();
  render(
    <>
      <Menu
        button="開く"
        buttonClass="x"
        menuLabel="一覧"
        columns={columns}
        items={['a', 'b', 'c', 'd'].map((id) => ({
          id,
          content: id,
          onSelect: () => picked(id),
        }))}
      />
      <button type="button">外</button>
    </>
  );
  return picked;
}
const item = (name: string) => screen.getByRole('menuitem', { name });

describe('<Menu>', () => {
  it('開くと最初の項目へフォーカスし、上下キーと Home / End で動く', async () => {
    renderMenu();
    const button = screen.getByRole('button', { name: '開く' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(item('a')).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(item('c')).toHaveFocus();
    await userEvent.keyboard('{End}{ArrowDown}');
    expect(item('a')).toHaveFocus();
  });

  it('画面の下に切れないよう、開いたメニューを見える所まで送る', async () => {
    const shown = vi.spyOn(Element.prototype, 'scrollIntoView');
    renderMenu();
    await userEvent.click(screen.getByRole('button', { name: '開く' }));
    expect(shown.mock.contexts).toContain(screen.getByRole('menu'));
    expect(shown).toHaveBeenCalledWith({ block: 'nearest' });
    shown.mockRestore();
  });

  it('2 列なら、上下は 1 行ずつ、左右は 1 つずつ動く', async () => {
    renderMenu(2);
    await userEvent.click(screen.getByRole('button', { name: '開く' }));
    await userEvent.keyboard('{ArrowDown}');
    expect(item('c')).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(item('d')).toHaveFocus();
  });

  it('選ぶと閉じて、開いたボタンへフォーカスを戻す', async () => {
    const picked = renderMenu();
    await userEvent.click(screen.getByRole('button', { name: '開く' }));
    await userEvent.click(item('b'));
    expect(picked).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '開く' })).toHaveFocus();
  });

  it('Esc と、外側を押したときに閉じる', async () => {
    renderMenu();
    const button = screen.getByRole('button', { name: '開く' });
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: '外' }));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
