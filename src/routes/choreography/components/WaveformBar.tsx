import { memo, useId } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import type { AudioMeta } from '../hooks/useAudio';
import { fmtClock } from '../format';
import { clamp } from '../limits';

interface Props {
  audio: AudioMeta | null;
  time: number;
  totalDur: number;
  onSeek: (t: number) => void;
}

/** 棒の数と、絵の枠の大きさ（viewBox の単位） */
const SAMPLE_COUNT = 200;
const WIDTH = 800;
const HEIGHT = 36;
/** 左右キーで動かす時間（秒） */
const STEP_S = 5;

/** 音源が無いときの平らな線。架空の波形は描かない */
const FLAT: readonly number[] = Array.from({ length: SAMPLE_COUNT }, () => 0);

/** 200 本の棒。音源と幅が変わらない限り描き直さない */
const Bars = memo(function Bars({ samples, span }: { samples: readonly number[]; span: number }) {
  const pitch = span / samples.length;
  return (
    <>
      {samples.map((sample, i) => {
        const h = sample * (HEIGHT - 6) + 2;
        return <rect key={i} x={i * pitch} y={(HEIGHT - h) / 2} width={pitch * 0.55} height={h} />;
      })}
    </>
  );
});

/**
 * 音源の波形と再生位置。押すとその時刻へ、左右キーで 5 秒ずつ移る。
 * 波形は音源の長さのぶんだけに描く（公演より短い曲は途中で終わり、長い曲は端で切れる）。
 * 再生位置の変化は clipPath の幅 1 箇所だけを更新し、棒は描き直さない。
 */
export const WaveformBar = memo(function WaveformBar({ audio, time, totalDur, onSeek }: Props) {
  // useId の ':' は url(#…) で扱いにくいので外す
  const clipId = 'wf-' + useId().replace(/:/g, '');
  const progress = totalDur > 0 ? clamp(time / totalDur, 0, 1) : 0;
  const span = audio && totalDur > 0 ? (audio.duration / totalDur) * WIDTH : WIDTH;

  const onClick = (e: MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    onSeek(clamp((e.clientX - box.left) / box.width, 0, 0.9999) * totalDur);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const to: Record<string, number> = {
      ArrowLeft: time - STEP_S,
      ArrowRight: time + STEP_S,
      Home: 0,
      End: totalDur,
    };
    const next = to[e.key];
    if (next === undefined) return;
    e.preventDefault();
    // 総尺ちょうどは先頭に戻ってしまうので、わずかに手前で止める
    onSeek(clamp(next, 0, Math.max(0, totalDur - 0.01)));
  };

  return (
    <div
      className="music-track"
      onClick={onClick}
      onKeyDown={onKeyDown}
      role="slider"
      tabIndex={0}
      aria-label="再生位置"
      aria-valuemin={0}
      aria-valuemax={Math.round(totalDur)}
      aria-valuenow={Math.round(time)}
      aria-valuetext={`${fmtClock(time)}（全体 ${fmtClock(totalDur)}）`}
      title="押した時刻へ移る（←→で 5 秒ずつ）"
    >
      {!audio && <span className="wf-empty">音源を読み込むと、ここに波形が出ます</span>}
      <svg viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`} preserveAspectRatio="none">
        <g className="wf-base">
          <Bars samples={audio?.samples ?? FLAT} span={span} />
        </g>
        {audio && (
          <>
            <defs>
              <clipPath id={clipId}>
                <rect x={0} y={0} width={WIDTH * progress} height={HEIGHT} />
              </clipPath>
            </defs>
            <g className="wf-done" clipPath={`url(#${clipId})`}>
              <Bars samples={audio.samples} span={span} />
            </g>
          </>
        )}
      </svg>
    </div>
  );
});
