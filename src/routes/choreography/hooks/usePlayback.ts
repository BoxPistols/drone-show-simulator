import { useCallback, useEffect, useRef, useState } from 'react';
import { useLatestRef } from '~/hooks/useLatestRef';
import { advanceClock, createClock, seekClock, type ClockRef } from '../clock';
import type { useAudio } from './useAudio';

/** 文字と再生位置の線を描き直す間隔（ミリ秒）。プレビューは clockRef を直接読んで毎フレーム描く */
const UI_TICK_MS = 66;

export interface Playback {
  clockRef: ClockRef;
  playing: boolean;
  /** 画面に出す再生位置（秒）。再生中は約 15 回/秒だけ更新する */
  time: number;
  setPlaying: (on: boolean) => void;
  toggle: () => void;
  seek: (t: number) => void;
}

/** 再生の時計。音源があれば、再生・停止・シーク・先頭への折り返しに合わせて鳴らす */
export function usePlayback(
  totalDur: number,
  sound: Pick<ReturnType<typeof useAudio>, 'audio' | 'startAt' | 'stop'>,
  autoPlay: boolean
): Playback {
  const [playing, setPlaying] = useState(autoPlay);
  const [time, setTime] = useState(0);
  const clockRef = useRef(createClock());
  const soundRef = useLatestRef(sound);
  const playingRef = useLatestRef(playing);

  const seek = useCallback(
    (t: number) => {
      seekClock(clockRef.current, t);
      setTime(t);
      if (playingRef.current) soundRef.current.startAt(t);
    },
    [playingRef, soundRef]
  );
  const toggle = useCallback(() => setPlaying((p) => !p), []);

  // 毎フレーム進めるのは ref だけ。state を毎フレーム変えると、ページ全体が 60 回/秒で描き直される
  useEffect(() => {
    if (!playing) return;
    const clock = clockRef.current;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      // 最初の 1 回は、now が last より少し前の時刻になることがある
      const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
      last = now;
      const before = clock.time;
      advanceClock(clock, dt, totalDur);
      if (clock.time < before) soundRef.current.startAt(clock.time);
      if (now - lastUi >= UI_TICK_MS) {
        lastUi = now;
        setTime(clock.time);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      setTime(clock.time);
    };
  }, [playing, totalDur, soundRef]);

  // 演目を減らして全体が短くなり、再生位置が外へ出たら、終わりの手前に収める
  useEffect(() => {
    if (clockRef.current.time >= totalDur) seek(Math.max(0, totalDur - 0.01));
  }, [totalDur, seek]);

  const { audio } = sound;
  useEffect(() => {
    if (!audio || !playing) return;
    const { startAt, stop } = soundRef.current;
    // 別のタブを見ている間は、requestAnimationFrame が呼ばれず時計が止まる。音だけ先へ進まないように、一緒に止める
    const follow = () => (document.hidden ? stop() : startAt(clockRef.current.time));
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      stop();
    };
  }, [audio, playing, soundRef]);

  return { clockRef, playing, time, setPlaying, toggle, seek };
}
