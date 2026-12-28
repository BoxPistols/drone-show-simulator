import { type KeyboardEvent, memo, useCallback, useRef } from 'react';
import type { ComputedFormation } from '~/types/formations';
import type { HudInfo } from '../types';
import { fmtTime } from '../utils';
import { actProgress } from './progress';
import { type Store, useStoreValue } from './store';

interface Props {
  formations: readonly ComputedFormation[];
  currentIndex: number;
  hud: Store<HudInfo>;
  onSeek: (i: number) => void;
}

/** いまの演目の進み。1/500 より細かい変化では描き直さない（幅 500px の区切りで 1px に当たる） */
function LiveFill({ hud, start, dur }: { hud: Store<HudInfo>; start: number; dur: number }) {
  const k = useStoreValue(hud, (h) => Math.round(actProgress(h.time, start, dur) * 500) / 500);
  // width を動かすと毎回配置の計算が走るので、transform で伸ばす
  return <span className="act-fill" style={{ transform: `scaleX(${String(k)})` }} />;
}

interface ActProps {
  formation: ComputedFormation;
  index: number;
  state: 'past' | 'current' | 'next';
  hud: Store<HudInfo>;
  onSeek: (i: number) => void;
  onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => void;
}

const Act = memo(function Act({ formation: f, index, state, hud, onSeek, onKeyDown }: ActProps) {
  return (
    <button
      type="button"
      className={`act ${state}`}
      // 帯の長さは演目の秒数に比例させる
      style={{ flexGrow: f.dur }}
      // Tab で止まるのは今の演目の 1 か所だけ。帯の中は矢印キーで動く
      tabIndex={state === 'current' ? 0 : -1}
      onClick={() => onSeek(index)}
      onKeyDown={onKeyDown}
      aria-label={`演目 ${String(index + 1)}: ${f.jp}（${fmtTime(f.start)} から、長さ ${fmtTime(f.dur)}）`}
      aria-current={state === 'current' ? 'true' : undefined}
    >
      <span className="act-line">
        {state === 'current' && <LiveFill hud={hud} start={f.start} dur={f.dur} />}
      </span>
      <span className="act-text">
        <span className="act-name">{f.jp}</span>
        <span className="act-num">{index + 1}</span>
      </span>
      {/* 指しているあいだと、フォーカスのあるあいだだけ出す札 */}
      <span className="act-tip">
        {f.jp} <span>{fmtTime(f.start)} から</span>
      </span>
    </button>
  );
});

/**
 * 演目の区切りが見える進み具合の帯。押すとその演目の頭へ移る。
 * 帯の上では ← → で前後、Home / End で最初と最後の演目へ移り、フォーカスも一緒に動く。
 */
export const ProgrammeBar = memo(function ProgrammeBar({
  formations,
  currentIndex,
  hud,
  onSeek,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const last = formations.length - 1;

  const onKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const acts = Array.from(rootRef.current?.querySelectorAll('button') ?? []);
      const at = acts.indexOf(e.currentTarget);
      const to: Record<string, number> = {
        ArrowLeft: Math.max(0, at - 1),
        ArrowRight: Math.min(last, at + 1),
        Home: 0,
        End: last,
      };
      const next = to[e.key];
      if (next === undefined) return;
      e.preventDefault();
      if (next === at) return;
      onSeek(next);
      acts[next]?.focus();
    },
    [last, onSeek]
  );

  return (
    <div className="acts" ref={rootRef} role="group" aria-label="演目">
      {formations.map((f, i) => (
        <Act
          key={f.id}
          formation={f}
          index={i}
          state={i === currentIndex ? 'current' : i < currentIndex ? 'past' : 'next'}
          hud={hud}
          onSeek={onSeek}
          onKeyDown={onKeyDown}
        />
      ))}
    </div>
  );
});
