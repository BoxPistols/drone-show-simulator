import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudio } from './useAudio';

/** 読み終わるのを、テストが選んだ順にできる AudioContext の代わり */
class FakeContext {
  static made: FakeContext[] = [];
  state = 'running';
  waiting: { done: (b: AudioBuffer) => void; fail: (e: Error) => void }[] = [];
  close = vi.fn(() => Promise.resolve());
  constructor() {
    FakeContext.made.push(this);
  }
  decodeAudioData() {
    return new Promise<AudioBuffer>((done, fail) => this.waiting.push({ done, fail }));
  }
}

const buffer = (duration: number) =>
  ({ duration, getChannelData: () => new Float32Array(400).fill(0.5) }) as unknown as AudioBuffer;
const song = (name: string) => new File(['x'], name, { type: 'audio/mpeg' });
/** ファイルを読み終えて、decodeAudioData が呼ばれるまで待つ */
const reading = (n: number) =>
  vi.waitFor(() => expect(FakeContext.made[0]?.waiting).toHaveLength(n));

describe('useAudio', () => {
  beforeEach(() => {
    FakeContext.made = [];
    vi.stubGlobal('AudioContext', FakeContext);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('続けて選び直したら、先に選んだ曲が後から読み終わっても、最後に選んだ曲を使う', async () => {
    const { result } = renderHook(() => useAudio());
    const first = result.current.load(song('長い曲.mp3'));
    await reading(1);
    const second = result.current.load(song('短い曲.mp3'));
    await reading(2);
    const [long, short] = FakeContext.made[0]!.waiting;
    await act(async () => {
      short!.done(buffer(60));
      await second;
      long!.done(buffer(300));
      await first;
    });
    expect(await first).toBe('stale');
    expect(result.current.audio).toMatchObject({ name: '短い曲.mp3', duration: 60 });
    expect(result.current.audio?.samples).toHaveLength(200);
  });

  it('読んでいる間にページを離れたら、結果を捨てて AudioContext を閉じる', async () => {
    const { result, unmount } = renderHook(() => useAudio());
    const loading = result.current.load(song('曲.mp3'));
    await reading(1);
    unmount();
    expect(FakeContext.made[0]!.close).toHaveBeenCalledOnce();
    FakeContext.made[0]!.waiting[0]!.done(buffer(60));
    expect(await loading).toBe('stale');
  });

  it('音源として読めないファイルと、音を扱えないブラウザを区別して伝える', async () => {
    const { result } = renderHook(() => useAudio());
    const loading = result.current.load(song('写真.jpg'));
    await reading(1);
    FakeContext.made[0]!.waiting[0]!.fail(new Error('EncodingError'));
    expect(await loading).toBe('unreadable');
    expect(result.current.audio).toBeNull();
    vi.stubGlobal('AudioContext', undefined);
    expect(await result.current.load(song('曲.mp3'))).toBe('unsupported');
  });
});
