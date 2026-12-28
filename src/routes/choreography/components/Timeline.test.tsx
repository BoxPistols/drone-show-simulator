import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { makeEditable, startTimes, totalDuration } from '../store';
import { Timeline } from './Timeline';

const formations = [makeEditable(FORMATIONS[0]!, 'a'), makeEditable(FORMATIONS[1]!, 'b')].map(
  (f, i) => ({ ...f, dur: i === 0 ? 20 : 40 })
);
type OnSetDur = React.ComponentProps<typeof Timeline>['onSetDur'];
const starts = startTimes(formations);
const totalDur = totalDuration(formations);

function renderTimeline(over: Partial<React.ComponentProps<typeof Timeline>> = {}) {
  const props = {
    formations,
    starts,
    totalDur,
    selectedIndex: 0,
    time: 0,
    bpm: 120,
    onSelect: vi.fn(),
    onSeek: vi.fn(),
    onSetDur: vi.fn(),
    ...over,
  };
  return { ...render(<Timeline {...props} />), props };
}

describe('<Timeline>', () => {
  it('draws one beat line per beat and marks every 4th as a bar', () => {
    const { container } = renderTimeline();
    // 60 秒 × 2 拍/秒 = 120 拍 + 0 拍目
    expect(container.querySelectorAll('.tl-beat')).toHaveLength(121);
    expect(container.querySelectorAll('.tl-beat.bar')).toHaveLength(31);
  });

  it('draws no beat grid when bpm is 0', () => {
    const { container } = renderTimeline({ bpm: 0 });
    expect(container.querySelectorAll('.tl-beat')).toHaveLength(0);
  });

  it('keeps the same beat elements when only the playhead moves (memoized grid)', () => {
    const { container, rerender, props } = renderTimeline({ time: 1 });
    const before = Array.from(container.querySelectorAll('.tl-beat'));
    rerender(<Timeline {...props} time={30} />);
    const after = Array.from(container.querySelectorAll('.tl-beat'));
    expect(after).toEqual(before);
    expect(container.querySelector('.tl-playhead')).toHaveStyle({ left: '50%' });
  });

  it('clicking a block selects it and seeks just past its start', async () => {
    const { getByRole, props } = renderTimeline();
    await userEvent.click(getByRole('button', { name: /^2: / }));
    expect(props.onSelect).toHaveBeenCalledWith(1);
    expect(props.onSeek).toHaveBeenCalledWith(20.01);
  });

  it('長さのつまみは、左右キーで 1 秒、Shift を足すと 5 秒ずつ変える', () => {
    const { getByRole, props } = renderTimeline();
    const grip = getByRole('slider', { name: '球体の長さ' });
    expect(grip).toHaveAttribute('aria-valuetext', '20 秒');
    fireEvent.keyDown(grip, { key: 'ArrowRight' });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 21, true);
    fireEvent.keyDown(grip, { key: 'ArrowLeft', shiftKey: true });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 15, true);
    // 押しっぱなしの 2 回目からは「元に戻す」に積まない
    fireEvent.keyDown(grip, { key: 'ArrowRight', repeat: true });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 21, false);
  });

  it('つまみのドラッグは、拍に合わせながら長さを変え、最初の 1 回だけ「元に戻す」に積む', () => {
    const { container, getByRole, props } = renderTimeline();
    // 60 秒が 600px。1px で 0.1 秒、1 拍は 0.5 秒
    container.querySelector<HTMLElement>('.tl-row')!.getBoundingClientRect = () =>
      ({ left: 0, width: 600, top: 0, height: 56, right: 600, bottom: 56 }) as DOMRect;
    const grip = getByRole('slider', { name: '球体の長さ' });
    fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 200 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 249.5 });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 25, true); // 24.95 秒は 25 秒の拍へ
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 252 });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 25.2, false);
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: -500 });
    expect(props.onSetDur).toHaveBeenLastCalledWith(0, 5, false);
    fireEvent.pointerUp(grip, { pointerId: 1 });
    vi.mocked(props.onSetDur).mockClear();
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 300 });
    expect(props.onSetDur).not.toHaveBeenCalled();
  });

  it('長さは 120 秒まで。それより長い演目（ファイルから読んだ物）は、動かし始めの長さまで戻せる', () => {
    const ROW = { left: 0, width: 600, top: 0, height: 56, right: 600, bottom: 56 } as DOMRect;
    const long = formations.map((f, i) => ({ ...f, dur: i === 0 ? 20 : 180 }));
    const { container, getByRole, props, rerender } = renderTimeline({
      formations: long,
      starts: [0, 20],
      totalDur: 200,
      selectedIndex: 1,
    });
    container.querySelector<HTMLElement>('.tl-row')!.getBoundingClientRect = () => ROW;
    const drag = (name: string, ...to: number[]) => {
      const grip = getByRole('slider', { name });
      fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 300 });
      for (const clientX of to) fireEvent.pointerMove(grip, { pointerId: 1, clientX });
      fireEvent.pointerUp(grip, { pointerId: 1 });
      return vi.mocked<OnSetDur>(props.onSetDur).mock.lastCall?.[1];
    };
    expect(drag('球体の長さ', 5000)).toBe(120);
    // 縮めてから、押したまま右へ戻す
    expect(drag('単螺旋の長さ', 200, 5000)).toBe(180);

    // キーでは、つまみにフォーカスが来たときの長さまで
    const grip = getByRole('slider', { name: '単螺旋の長さ' });
    expect(grip).toHaveAttribute('aria-valuemax', '180');
    fireEvent.focus(grip);
    rerender(
      <Timeline {...props} formations={long.map((f, i) => ({ ...f, dur: i === 0 ? 20 : 179 }))} />
    );
    fireEvent.keyDown(grip, { key: 'ArrowRight', shiftKey: true });
    expect(props.onSetDur).toHaveBeenLastCalledWith(1, 180, true);
  });

  it('つまみを動かさずに離すと、帯を押したのと同じく、その演目の頭へ移る', () => {
    const { container, getByRole, props } = renderTimeline();
    container.querySelector<HTMLElement>('.tl-row')!.getBoundingClientRect = () =>
      ({ left: 0, width: 600, top: 0, height: 56, right: 600, bottom: 56 }) as DOMRect;
    const grip = getByRole('slider', { name: '単螺旋の長さ' });
    fireEvent.pointerDown(grip, { button: 0, pointerId: 1, clientX: 590 });
    fireEvent.pointerMove(grip, { pointerId: 1, clientX: 591 }); // 指やマウスのわずかなぶれ
    fireEvent.pointerUp(grip, { pointerId: 1 });
    expect(props.onSetDur).not.toHaveBeenCalled();
    expect(props.onSelect).toHaveBeenLastCalledWith(1);
    expect(props.onSeek).toHaveBeenLastCalledWith(20.01);
  });

  it('目盛りを押すかなぞると、その時刻へ移る', () => {
    const { container, props } = renderTimeline();
    container.querySelector<HTMLElement>('.tl-body')!.getBoundingClientRect = () =>
      ({ left: 100, width: 600, top: 0, height: 100, right: 700, bottom: 100 }) as DOMRect;
    const ruler = container.querySelector('.tl-ruler')!;
    fireEvent.pointerDown(ruler, { button: 0, pointerId: 1, clientX: 400 });
    expect(props.onSeek).toHaveBeenLastCalledWith(30);
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 500 });
    expect(props.onSeek).toHaveBeenLastCalledWith(40);
    fireEvent.pointerUp(ruler, { pointerId: 1 });
    fireEvent.pointerMove(ruler, { pointerId: 1, clientX: 600 });
    expect(props.onSeek).toHaveBeenCalledTimes(2);
  });

  it('帯は左右キーで隣へ移れる', () => {
    const { getByRole, props } = renderTimeline();
    fireEvent.keyDown(getByRole('button', { name: /^1: / }), { key: 'ArrowRight' });
    expect(props.onSelect).toHaveBeenCalledWith(1);
    expect(getByRole('button', { name: /^2: / })).toHaveFocus();
  });
});
