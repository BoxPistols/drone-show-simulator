import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FORMATIONS, TOTAL_TIME } from '~/lib/formations';
import { hudStore } from './testing';
import { TransportBar } from './TransportBar';

type Props = React.ComponentProps<typeof TransportBar>;

function defaults(): Props {
  return {
    kind: 'row',
    viewKind: 'segment',
    settingsText: true,
    formations: FORMATIONS,
    currentIndex: 2,
    totalTime: TOTAL_TIME,
    hud: hudStore({ time: 83.4 }),
    playing: true,
    speed: 1,
    camera: 'orbit',
    settingsOpen: false,
    fullscreen: false,
    onPlayToggle: vi.fn(),
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onSeek: vi.fn(),
    onCameraChange: vi.fn(),
    onCameraCycle: vi.fn(),
    onSettings: vi.fn(),
    onFullscreen: vi.fn(),
  };
}

describe('<TransportBar>', () => {
  it('puts playback, the act strip, the view, settings and full screen in one toolbar', () => {
    render(<TransportBar {...defaults()} />);
    const bar = within(screen.getByRole('toolbar', { name: /再生コントロール/ }));
    // 前・再生・次 ＋ 演目 9 ＋ 設定・全画面
    expect(bar.getAllByRole('button')).toHaveLength(3 + FORMATIONS.length + 2);
    expect(bar.getAllByRole('radio')).toHaveLength(3);
  });

  it('shows the act name, its number and the elapsed time', () => {
    render(<TransportBar {...defaults()} />);
    const now = screen.getByText('経過時間').closest('p');
    expect(now).toHaveTextContent('円環');
    expect(now).toHaveTextContent('3/9');
    expect(now).toHaveTextContent('01:23 / 06:08');
  });

  it('updates the clock from the store without new props', () => {
    const props = defaults();
    render(<TransportBar {...props} />);
    act(() => props.hud.set({ ...props.hud.get(), time: 90 }));
    expect(screen.getByText('経過時間').closest('p')).toHaveTextContent('01:30 / 06:08');
  });

  it('shows the speed only when it is not the normal one', () => {
    const { rerender } = render(<TransportBar {...defaults()} />);
    expect(screen.queryByText(/速さ/)).not.toBeInTheDocument();
    rerender(<TransportBar {...defaults()} speed={2} />);
    expect(screen.getByText('速さ 2×')).toBeInTheDocument();
  });

  it('opens the settings from its button and hands the button over for returning focus', async () => {
    const props = defaults();
    const { rerender } = render(<TransportBar {...props} />);
    const button = screen.getByRole('button', { name: /演出設定/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(props.onSettings).toHaveBeenCalledWith(button);
    rerender(<TransportBar {...props} settingsOpen />);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  it('shows pause icon while playing and reflects aria-pressed', () => {
    render(<TransportBar {...defaults()} playing />);
    const play = screen.getByRole('button', { name: /一時停止/ });
    expect(play).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows play icon while paused (aria-label switches to 再生)', () => {
    render(<TransportBar {...defaults()} playing={false} />);
    expect(screen.getByRole('button', { name: '再生 (Space)' })).toBeInTheDocument();
  });

  it('forwards prev / next / play clicks', async () => {
    const props = defaults();
    render(<TransportBar {...props} />);
    await userEvent.click(screen.getByRole('button', { name: /前の演目/ }));
    await userEvent.click(screen.getByRole('button', { name: /次の演目/ }));
    await userEvent.click(screen.getByRole('button', { name: /一時停止/ }));
    expect(props.onPrev).toHaveBeenCalledTimes(1);
    expect(props.onNext).toHaveBeenCalledTimes(1);
    expect(props.onPlayToggle).toHaveBeenCalledTimes(1);
  });

  it('chooses the view directly, or cycles through it on narrow screens', async () => {
    const props = defaults();
    const { rerender } = render(<TransportBar {...props} />);
    expect(screen.getByRole('radio', { name: '観客席' })).toBeChecked();
    await userEvent.click(screen.getByRole('radio', { name: '一周' }));
    expect(props.onCameraChange).toHaveBeenCalledWith('fly');

    rerender(<TransportBar {...props} viewKind="icon" camera="drone" />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /視点を切り替える（いまは機体）/ }));
    expect(props.onCameraCycle).toHaveBeenCalledTimes(1);
  });

  it('keeps the reading order the same as the visual order', () => {
    const order = () =>
      screen
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label') ?? '')
        .map((l) => (l.startsWith('演目') ? '演目' : l.startsWith('前の') ? '再生' : ''))
        .filter(Boolean);
    const { unmount } = render(<TransportBar {...defaults()} kind="row" />);
    expect(order()[0]).toBe('再生');
    unmount();
    // 2 段のときは帯が上の段に来る
    render(<TransportBar {...defaults()} kind="stack" />);
    expect(order()[0]).toBe('演目');
  });

  it('drops the act strip on very low screens but keeps prev / next', () => {
    render(<TransportBar {...defaults()} kind="mini" />);
    expect(screen.queryByRole('group', { name: '演目' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /次の演目/ })).toBeInTheDocument();
  });

  it('hides the full screen button where the browser cannot do it', () => {
    const { rerender } = render(<TransportBar {...defaults()} fullscreen={null} />);
    expect(screen.queryByRole('button', { name: /全画面/ })).not.toBeInTheDocument();
    rerender(<TransportBar {...defaults()} fullscreen />);
    expect(screen.getByRole('button', { name: /全画面をやめる/ })).toBeInTheDocument();
  });
});
