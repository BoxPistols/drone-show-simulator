import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToday } from './useToday';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useToday', () => {
  it('開いたまま日付が変わったら、次の日になる', () => {
    vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 30));
    const { result } = renderHook(() => useToday());
    expect(result.current).toBe('2026-12-31');
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe('2027-01-01');
    // その次の日も続けて追う
    act(() => {
      vi.advanceTimersByTime(24 * 60 * 60_000);
    });
    expect(result.current).toBe('2027-01-02');
  });

  it('端末が眠っていた間に日付が変わっていたら、画面に戻ったときに直す', () => {
    vi.setSystemTime(new Date(2026, 3, 19, 12, 0));
    const { result } = renderHook(() => useToday());
    // タイマーは進まず、時計だけが進んだ状態
    vi.setSystemTime(new Date(2026, 3, 21, 9, 0));
    expect(result.current).toBe('2026-04-19');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe('2026-04-21');
  });
});
