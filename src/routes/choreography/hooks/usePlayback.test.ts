import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioMeta } from './useAudio';
import { usePlayback } from './usePlayback';

const song = { name: '曲.mp3', duration: 90, samples: [] } as unknown as AudioMeta;
const makeSound = () => ({ audio: song, startAt: vi.fn(), stop: vi.fn() });

describe('usePlayback', () => {
  let hidden = false;
  const show = (on: boolean) => {
    hidden = !on;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    hidden = false;
    // 時計を進めずに、鳴らし方だけを見る
    vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(1);
    vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('音源は、再生を始めた位置と、再生中に移った位置から鳴らす', () => {
    const sound = makeSound();
    const { result } = renderHook(() => usePlayback(100, sound, false));
    act(() => result.current.seek(12));
    expect(sound.startAt).not.toHaveBeenCalled();
    act(() => result.current.toggle());
    expect(sound.startAt).toHaveBeenLastCalledWith(12);
    act(() => result.current.seek(40));
    expect(sound.startAt).toHaveBeenLastCalledWith(40);
    act(() => result.current.toggle());
    expect(sound.stop).toHaveBeenCalledTimes(1);
  });

  it('別のタブを見ている間は音を止め、戻ったら絵と同じ位置から鳴らす', () => {
    const sound = makeSound();
    const { result, unmount } = renderHook(() => usePlayback(100, sound, true));
    act(() => result.current.seek(25));
    sound.startAt.mockClear();
    show(false);
    expect(sound.stop).toHaveBeenCalledTimes(1);
    expect(sound.startAt).not.toHaveBeenCalled();
    show(true);
    expect(sound.startAt).toHaveBeenLastCalledWith(25);
    unmount();
    sound.startAt.mockClear();
    show(true);
    expect(sound.startAt).not.toHaveBeenCalled();
  });
});
