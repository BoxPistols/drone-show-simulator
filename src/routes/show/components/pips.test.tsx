import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { DroneCoord } from '../types';
import { PipList } from './PipList';
import { PipViews } from './PipViews';
import { createStore } from './store';

describe('<PipList>', () => {
  const renderList = (over: Partial<React.ComponentProps<typeof PipList>> = {}) => {
    const props = {
      pips: [4, 99],
      maxPips: 4,
      notice: null,
      onRemove: vi.fn(),
      onPromote: vi.fn(),
      ...over,
    };
    return { ...render(<PipList {...props} />), props };
  };

  it('lists PiPs with promote and close actions', async () => {
    const { props } = renderList();
    const list = screen.getByRole('list', { name: '小窓で見ている機体' });
    expect(list).toHaveTextContent('AS-005');
    expect(list).toHaveTextContent('AS-100');
    await userEvent.click(screen.getByRole('button', { name: 'AS-100 をメインの視点にする' }));
    expect(props.onPromote).toHaveBeenCalledWith(99);
    await userEvent.click(screen.getByRole('button', { name: 'AS-005 の小窓を閉じる' }));
    expect(props.onRemove).toHaveBeenCalledWith(4);
  });

  it('says why PiPs are not shown, and how to add one when there are none', () => {
    const { rerender, props } = renderList({ notice: '軽量モードのため小窓は表示していません' });
    expect(screen.getByRole('status')).toHaveTextContent('軽量モード');
    rerender(<PipList {...props} pips={[]} notice={null} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText(/小窓に追加/)).toBeInTheDocument();
    // 軽量モードでは足せないので、足し方ではなく理由を出す
    rerender(<PipList {...props} pips={[]} maxPips={0} notice={null} />);
    expect(screen.queryByText(/小窓に追加/)).not.toBeInTheDocument();
    expect(screen.getByText(/軽量モードを切ると/)).toBeInTheDocument();
  });
});

describe('<PipViews>', () => {
  it('describes each PiP with its position and follows the store', async () => {
    const coords = createStore<readonly DroneCoord[]>([]);
    const onPromote = vi.fn();
    render(
      <PipViews
        views={[{ index: 9, rect: { x: 0, y: 0, w: 160, h: 90 } }]}
        coords={coords}
        onPromote={onPromote}
        onRemove={vi.fn()}
      />
    );
    const main = screen.getByRole('button', { name: /小窓 1: AS-010/ });
    expect(main).toHaveAccessibleDescription('位置を取得中');
    act(() => coords.set([{ index: 9, x: -1.234, y: 91.6, z: 5 }]));
    expect(main).toHaveAccessibleDescription('x -1.2 y 91.6 z 5.0 m');
    expect(main).toHaveTextContent('高さ 92 m');
    await userEvent.click(main);
    expect(onPromote).toHaveBeenCalledWith(9);
  });
});
