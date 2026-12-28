import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ThemeMenu } from './ThemeMenu';

describe('<ThemeMenu>', () => {
  it('明るい・暗い・端末に合わせるから選べて、選んだものが印と名前に出る', async () => {
    const user = userEvent.setup();
    render(<ThemeMenu />);
    await user.click(screen.getByRole('button', { name: /画面の明るさ/ }));
    expect(screen.getAllByRole('menuitemradio')).toHaveLength(3);

    await user.click(screen.getByRole('menuitemradio', { name: '暗い' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: '画面の明るさ：暗い' });
    expect(button).toHaveFocus();

    await user.click(button);
    expect(screen.getByRole('menuitemradio', { name: '暗い' })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  it('矢印で項目を移り、Enter で選び、Esc で閉じて元のボタンへ戻る', async () => {
    const user = userEvent.setup();
    render(<ThemeMenu />);
    const button = screen.getByRole('button', { name: /画面の明るさ/ });
    await user.click(button);
    screen.getByRole('menuitemradio', { name: '明るい' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('menuitemradio', { name: '暗い' })).toHaveFocus();
    await user.keyboard('{Home}{Enter}');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');

    await user.click(screen.getByRole('button', { name: '画面の明るさ：明るい' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /画面の明るさ/ })).toHaveFocus();
  });
});
