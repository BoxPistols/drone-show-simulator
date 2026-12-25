import { useCallback, useEffect, useRef, useState } from 'react';

export interface AudioMeta {
  name: string;
  duration: number;
  samples: number[];
  buffer: AudioBuffer;
}

interface AudioContextCtor {
  new (): AudioContext;
}

/**
 * 読み込みの結果。unsupported = 音を扱えないブラウザ、unreadable = 音源として読めないファイル、
 * stale = 待つ間に別の音源を選び直したか、ページを離れた（何もしなくてよい）
 */
export type LoadResult = AudioMeta | 'unsupported' | 'unreadable' | 'stale';

const WAVEFORM_SAMPLES = 200;

function downsamplePeaks(channel: Float32Array, n: number): number[] {
  const step = Math.max(1, Math.floor(channel.length / n));
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let peak = 0;
    const start = i * step;
    const end = Math.min(start + step, channel.length);
    for (let j = start; j < end; j++) {
      const v = Math.abs(channel[j]!);
      if (v > peak) peak = v;
    }
    out[i] = peak;
  }
  return out;
}

/**
 * 音源の読み込みと再生（Web Audio API）。いつ・どこから鳴らすかは呼ぶ側が決める。
 * 時刻の基準は usePlayback の時計で、ここでは持たない。
 */
export function useAudio(): {
  audio: AudioMeta | null;
  load: (file: File) => Promise<LoadResult>;
  clear: () => void;
  startAt: (offset: number) => void;
  stop: () => void;
} {
  const ctxRef = useRef<AudioContext | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  /** 読み込みの通し番号。長い曲は読むのに数秒かかるので、最後に選んだ物だけを使う */
  const turnRef = useRef(0);
  const [audio, setAudio] = useState<AudioMeta | null>(null);

  const stop = useCallback(() => {
    if (sourceRef.current) {
      try {
        sourceRef.current.stop();
      } catch {
        /* もう止まっている */
      }
      try {
        sourceRef.current.disconnect();
      } catch {
        /* もう外れている */
      }
      sourceRef.current = null;
    }
  }, []);

  const load = useCallback(async (file: File): Promise<LoadResult> => {
    const Ctor =
      (window.AudioContext as AudioContextCtor | undefined) ??
      (window as unknown as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    if (!Ctor) return 'unsupported';
    const ctx = (ctxRef.current ??= new Ctor());
    const turn = ++turnRef.current;
    const buffer = await file
      .arrayBuffer()
      .then((data) => ctx.decodeAudioData(data))
      .catch(() => null);
    if (turn !== turnRef.current) return 'stale';
    if (!buffer) return 'unreadable';
    const channel = buffer.getChannelData(0);
    const samples = downsamplePeaks(channel, WAVEFORM_SAMPLES);
    const meta: AudioMeta = { name: file.name, duration: buffer.duration, samples, buffer };
    setAudio(meta);
    return meta;
  }, []);

  const startAt = useCallback(
    (offset: number) => {
      if (!audio || !ctxRef.current) return;
      stop();
      const ctx = ctxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();
      if (offset >= audio.buffer.duration) return;
      const source = ctx.createBufferSource();
      source.buffer = audio.buffer;
      source.connect(ctx.destination);
      source.start(0, Math.max(0, offset));
      sourceRef.current = source;
    },
    [audio, stop]
  );

  const clear = useCallback(() => {
    turnRef.current++;
    stop();
    setAudio(null);
  }, [stop]);

  // 開いたままの AudioContext は音声の装置をつかみ続け、数にも上限がある。ページを離れるときに閉じる
  useEffect(
    () => () => {
      turnRef.current++;
      stop();
      void ctxRef.current?.close();
      ctxRef.current = null;
    },
    [stop]
  );

  return { audio, load, clear, startAt, stop };
}
