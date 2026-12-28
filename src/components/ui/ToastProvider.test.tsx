import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from '~/hooks/useToast';
import { ToastProvider } from './ToastProvider';

function Trigger({ msg = 'hello' }: { msg?: string }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(msg)}>
      go
    </button>
  );
}

/** 知らせが描かれるまでの 2 コマ（ミリ秒。偽の時計の 1 コマは 16ms） */
const PAINT = 32;

describe('<ToastProvider> + useToast', () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('exposes a live region with role=status + aria-live=polite (always mounted)', () => {
    render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>
    );
    const live = screen.getByRole('status');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('aria-atomic', 'true');
  });

  it('shows a message and auto-dismisses after the configured duration', () => {
    render(
      <ToastProvider duration={500}>
        <Trigger msg="保存しました" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(screen.getByRole('status')).toHaveTextContent('保存しました');

    act(() => {
      vi.advanceTimersByTime(PAINT + 500);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('画面が止まっている間は、消えるまでの時間を数えない', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    render(
      <ToastProvider duration={500}>
        <Trigger msg="当たる機体がありません" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    act(() => {
      vi.advanceTimersByTime(5000); // 1 コマも描けないまま 5 秒
    });
    expect(screen.getByRole('status')).toHaveTextContent('当たる機体がありません');
    frames.shift()!(0); // 知らせを描くコマ
    frames.shift()!(16); // 次のコマから数え始める
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(screen.getByRole('status')).toHaveTextContent('当たる機体がありません');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('長い文は、読み切れるように長く出す', () => {
    const long = '描画が重いため、今回の表示だけ軽量モードにしました（設定で戻せます）';
    const { rerender } = render(
      <ToastProvider>
        <Trigger msg="元に戻しました" />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    act(() => {
      vi.advanceTimersByTime(PAINT + 3600);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
    rerender(
      <ToastProvider>
        <Trigger msg={long} />
      </ToastProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'go' }));
    act(() => {
      vi.advanceTimersByTime(PAINT + 3600);
    });
    expect(screen.getByRole('status')).toHaveTextContent(long);
    act(() => {
      vi.advanceTimersByTime(long.length * 140 - 3600);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('続けて呼ぶと新しい文に替わり、時間も数え直す', () => {
    render(
      <ToastProvider duration={500}>
        <Trigger msg="元に戻しました" />
      </ToastProvider>
    );
    const button = screen.getByRole('button', { name: 'go' });
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(PAINT + 400);
    });
    fireEvent.click(button);
    act(() => {
      vi.advanceTimersByTime(PAINT + 400);
    });
    expect(screen.getByRole('status')).toHaveTextContent('元に戻しました');
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('throws when useToast is called outside the provider', () => {
    expect(() => render(<Trigger />)).toThrow(/useToast must be used within/);
  });
});
