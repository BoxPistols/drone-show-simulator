import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { initialFormations } from '../store';
import { FormationList } from './FormationList';

function renderList(over: Partial<React.ComponentProps<typeof FormationList>> = {}) {
  const props = {
    formations: initialFormations(),
    selectedIndex: 2,
    nowIndex: 4,
    focusTick: 0,
    onSelect: vi.fn(),
    onMove: vi.fn(),
    onAdd: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    ...over,
  };
  return { ...render(<FormationList {...props} />), props };
}

describe('<FormationList>', () => {
  it('番号・名前・長さを 1 行に出し、ボタンの中にボタンを入れない', () => {
    const { container } = renderList();
    const rows = container.querySelectorAll('.form-item');
    expect(rows).toHaveLength(9);
    expect(rows[1]).toHaveTextContent('2単螺旋00:38');
    expect(container.querySelector('button button')).toBeNull();
    expect(rows[2]).toHaveAttribute('aria-current', 'true');
    expect(rows[4]).toHaveTextContent('いま映っている');
  });

  it('Tab で止まるのは選んでいる行だけで、上下キーで隣を選ぶ', () => {
    const { container, props } = renderList();
    const rows = container.querySelectorAll<HTMLElement>('.form-item');
    expect(Array.from(rows).filter((r) => r.tabIndex === 0)).toEqual([rows[2]]);
    fireEvent.keyDown(rows[2]!, { key: 'ArrowDown' });
    expect(props.onSelect).toHaveBeenLastCalledWith(3);
    expect(rows[3]).toHaveFocus();
    fireEvent.keyDown(rows[3]!, { key: 'End' });
    expect(props.onSelect).toHaveBeenLastCalledWith(8);
  });

  it('Alt+上下キーと、道具欄のボタンで並べ替える', async () => {
    const { container, props } = renderList();
    fireEvent.keyDown(container.querySelectorAll('.form-item')[2]!, {
      key: 'ArrowUp',
      altKey: true,
    });
    expect(props.onMove).toHaveBeenLastCalledWith(-1);
    await userEvent.click(screen.getByRole('button', { name: '下へ' }));
    expect(props.onMove).toHaveBeenLastCalledWith(1);
  });

  it('端の演目では動かせないと伝え、押しても何もしない（フォーカスは残す）', async () => {
    const { props } = renderList({ selectedIndex: 0 });
    const up = screen.getByRole('button', { name: '上へ' });
    expect(up).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(up);
    expect(props.onMove).not.toHaveBeenCalled();
    expect(up).toHaveFocus();
  });

  it('追加のメニューから形を選ぶ', async () => {
    const { props } = renderList();
    await userEvent.click(screen.getByRole('button', { name: '追加' }));
    expect(screen.getAllByRole('menuitem')).toHaveLength(9);
    await userEvent.click(screen.getByRole('menuitem', { name: '熊' }));
    expect(props.onAdd).toHaveBeenCalledWith('bear');
  });

  it('追加した直後は、選んでいる行へフォーカスを移す', () => {
    const { container, rerender, props } = renderList();
    rerender(<FormationList {...props} selectedIndex={5} focusTick={1} />);
    expect(container.querySelectorAll('.form-item')[5]).toHaveFocus();
  });

  it('最後の 1 つは消せない', async () => {
    const { props } = renderList({ formations: initialFormations().slice(0, 1), selectedIndex: 0 });
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(props.onDelete).not.toHaveBeenCalled();
  });
});
