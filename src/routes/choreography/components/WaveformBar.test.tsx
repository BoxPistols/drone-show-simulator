import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { AudioMeta } from '../hooks/useAudio';
import { WaveformBar } from './WaveformBar';

const audio: AudioMeta = {
  name: 'track.mp3',
  duration: 100,
  samples: Array.from({ length: 200 }, (_, i) => (i % 10) / 10),
  buffer: {} as AudioBuffer,
};

describe('<WaveformBar>', () => {
  it('draws 200 placeholder bars and no progress layer without audio', () => {
    const { container } = render(
      <WaveformBar audio={null} time={30} totalDur={100} onSeek={() => {}} />
    );
    expect(container.querySelectorAll('rect').length).toBe(200);
    expect(container.querySelectorAll('clipPath')).toHaveLength(0);
  });

  it('with audio, progress is a single clip rect whose width follows time', () => {
    const { container, rerender } = render(
      <WaveformBar audio={audio} time={25} totalDur={100} onSeek={() => {}} />
    );
    const clip = container.querySelector('clipPath rect');
    expect(clip).toHaveAttribute('width', '200');
    // 200 本 × 2 層 + クリップ矩形
    expect(container.querySelectorAll('rect').length).toBe(401);
    rerender(<WaveformBar audio={audio} time={50} totalDur={100} onSeek={() => {}} />);
    expect(container.querySelector('clipPath rect')).toHaveAttribute('width', '400');
  });

  it('clicking seeks proportionally to the click position', async () => {
    const onSeek = vi.fn();
    const { getByRole } = render(
      <WaveformBar audio={audio} time={0} totalDur={100} onSeek={onSeek} />
    );
    const track = getByRole('slider');
    track.getBoundingClientRect = () =>
      ({ left: 0, width: 400, top: 0, height: 36, right: 400, bottom: 36 }) as DOMRect;
    await userEvent.pointer({
      target: track,
      coords: { clientX: 100, clientY: 10 },
      keys: '[MouseLeft]',
    });
    expect(onSeek).toHaveBeenCalledWith(25);
  });

  it('左右キーで 5 秒ずつ、Home / End で端へ移る', () => {
    const onSeek = vi.fn();
    const { getByRole } = render(
      <WaveformBar audio={null} time={42} totalDur={100} onSeek={onSeek} />
    );
    const track = getByRole('slider', { name: '再生位置' });
    for (const key of ['ArrowRight', 'ArrowLeft', 'Home', 'End']) fireEvent.keyDown(track, { key });
    expect(onSeek.mock.calls.map(([t]) => t as number)).toEqual([47, 37, 0, 99.99]);
  });

  it('左右キーは、始まりと終わりを越えない', () => {
    const onSeek = vi.fn();
    const { getByRole, rerender } = render(
      <WaveformBar audio={null} time={2} totalDur={100} onSeek={onSeek} />
    );
    fireEvent.keyDown(getByRole('slider'), { key: 'ArrowLeft' });
    expect(onSeek).toHaveBeenLastCalledWith(0);
    rerender(<WaveformBar audio={null} time={98} totalDur={100} onSeek={onSeek} />);
    fireEvent.keyDown(getByRole('slider'), { key: 'ArrowRight' });
    expect(onSeek).toHaveBeenLastCalledWith(99.99);
  });

  it('波形は音源の長さのぶんだけに描く', () => {
    const { container } = render(
      <WaveformBar audio={{ ...audio, duration: 50 }} time={0} totalDur={100} onSeek={() => {}} />
    );
    const bars = container.querySelectorAll('.wf-base rect');
    const last = bars[bars.length - 1]!;
    // 公演 100 秒に対して 50 秒の曲なので、幅 800 の半分まで
    expect(Number(last.getAttribute('x')) + Number(last.getAttribute('width'))).toBeLessThan(400);
    expect(Number(last.getAttribute('x'))).toBeGreaterThan(390);
  });
});
