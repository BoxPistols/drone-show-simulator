import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { EASING_FN } from '~/lib/easing';
import type { EditableFormation } from '~/types/formations';
import { easingPath } from '../curves';
import { fmtClock, fmtSeconds } from '../format';
import { clamp, LIMITS, longestDur } from '../limits';
import { transitionSeconds } from '../motion';
import { beatLines, snapToBeat, tickStep } from '../ruler';

interface Props {
  formations: readonly EditableFormation[];
  starts: readonly number[];
  totalDur: number;
  selectedIndex: number;
  time: number;
  bpm: number;
  /** 横の倍率。1 で全体が収まる */
  zoom?: number;
  onSelect: (i: number) => void;
  onSeek: (t: number) => void;
  /** begin は、つまみを動かし始めた最初の 1 回だけ true */
  onSetDur: (i: number, dur: number, begin: boolean) => void;
  /** 音源の段 */
  children?: ReactNode;
}

const percent = (v: number, total: number) => `${total > 0 ? (v / total) * 100 : 0}%`;

/** 拍の縦線。拍の速さ・総尺・縮尺が変わらない限り描き直さない */
const BeatGrid = memo(function BeatGrid({
  totalDur,
  bpm,
  pxPerSec,
}: {
  totalDur: number;
  bpm: number;
  pxPerSec: number;
}) {
  return (
    <>
      {beatLines(totalDur, bpm, pxPerSec).map(({ t, bar }) => (
        <div
          key={t}
          className={bar ? 'tl-beat bar' : 'tl-beat'}
          style={{ left: percent(t, totalDur) }}
          aria-hidden="true"
        />
      ))}
    </>
  );
});

/** 目盛りの文字の幅（px）。右端からはみ出す物は出さない */
const TICK_LABEL_PX = 46;

const Ticks = memo(function Ticks({ totalDur, pxPerSec }: { totalDur: number; pxPerSec: number }) {
  const step = tickStep(pxPerSec);
  const last = totalDur - (pxPerSec > 0 ? TICK_LABEL_PX / pxPerSec : 0);
  return (
    <>
      {Array.from({ length: Math.max(1, Math.floor(last / step) + 1) }, (_, i) => (
        <span key={i} className="tl-tick" style={{ left: percent(i * step, totalDur) }}>
          {fmtClock(i * step)}
        </span>
      ))}
    </>
  );
});

/** これだけ動いたら、押したのではなく長さを変えていると見る（px） */
const DRAG_PX = 3;
/** 長さを変えるつまみの幅は、帯の長さのこの割合まで（上限と下限は CSS）。短い帯でも、押して選ぶ場所を残す */
const GRIP_SHARE = 0.4;

interface Drag {
  index: number;
  startX: number;
  dur: number;
  start: number;
  pxPerSec: number;
  begun: boolean;
}

/** 演目の帯と、長さを変えるつまみ */
const Blocks = memo(function Blocks({
  formations,
  starts,
  totalDur,
  selectedIndex,
  bpm,
  onSelect,
  onSeek,
  onSetDur,
  onDragging,
}: Pick<
  Props,
  | 'formations'
  | 'starts'
  | 'totalDur'
  | 'selectedIndex'
  | 'bpm'
  | 'onSelect'
  | 'onSeek'
  | 'onSetDur'
> & { onDragging: (on: boolean) => void }) {
  const rowRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  /** つまみにフォーカスが来たときの長さ（秒）。キーで縮めた後も、この長さまでは戻せる */
  const focusDur = useRef(0);

  const pick = (i: number) => {
    onSelect(i);
    onSeek(starts[i]! + 0.01);
  };
  const onBlockKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const to: Record<string, number> = {
      ArrowLeft: Math.max(0, i - 1),
      ArrowRight: Math.min(formations.length - 1, i + 1),
    };
    const next = to[e.key];
    if (next === undefined || next === i) return;
    e.preventDefault();
    pick(next);
    rowRef.current?.querySelectorAll<HTMLElement>('.tl-block')[next]?.focus();
  };

  const onGripDown = (e: PointerEvent<HTMLDivElement>, i: number) => {
    const row = rowRef.current;
    if (!row || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      index: i,
      startX: e.clientX,
      dur: formations[i]!.dur,
      start: starts[i]!,
      pxPerSec: row.getBoundingClientRect().width / totalDur,
      begun: false,
    };
    onSelect(i);
    onDragging(true);
  };
  const onGripMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d || !(d.pxPerSec > 0)) return;
    if (!d.begun && Math.abs(e.clientX - d.startX) < DRAG_PX) return;
    const moved = d.dur + (e.clientX - d.startX) / d.pxPerSec;
    // 終わりの時刻を拍に合わせてから、長さに直す
    const dur = snapToBeat(d.start + moved, bpm) - d.start;
    const next = Math.round(clamp(dur, LIMITS.dur.min, longestDur(d.dur)) * 100) / 100;
    onSetDur(d.index, next, !d.begun);
    d.begun = true;
  };
  const onGripUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;
    onDragging(false);
    // 動かさずに離したら、帯を押したのと同じ
    if (!d.begun && e.type === 'pointerup') pick(d.index);
  };
  const onGripKeyDown = (e: KeyboardEvent<HTMLDivElement>, i: number) => {
    const step = e.shiftKey ? 5 : 1;
    const by = e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0;
    if (by === 0) return;
    e.preventDefault();
    const now = formations[i]!.dur;
    const longest = longestDur(Math.max(now, focusDur.current));
    onSetDur(i, clamp(Math.round(now) + by, LIMITS.dur.min, longest), !e.repeat);
  };

  return (
    <div className="tl-row" ref={rowRef}>
      {formations.map((f, i) => {
        const selected = i === selectedIndex;
        return (
          <button
            key={f._uid}
            type="button"
            className="tl-block"
            aria-current={selected ? 'true' : undefined}
            aria-label={`${String(i + 1)}: ${f.jp} ${fmtClock(f.dur)}`}
            title={`${f.jp} ${fmtClock(f.dur)}`}
            tabIndex={selected ? 0 : -1}
            style={
              {
                left: percent(starts[i]!, totalDur),
                width: percent(f.dur, totalDur),
                '--tint': f.color,
              } as CSSProperties
            }
            onClick={() => pick(i)}
            onKeyDown={(e) => onBlockKeyDown(e, i)}
          >
            {/* 終わりの、次の形へ移る区間。線は動き方の曲線 */}
            <svg
              className="tl-move"
              style={{ width: percent(transitionSeconds(f), f.dur) }}
              viewBox="0 0 24 24"
              preserveAspectRatio="none"
              aria-hidden="true"
              focusable="false"
            >
              <path d={easingPath(EASING_FN[f.easing], 0, 22, 24, 16)} />
            </svg>
            <span className="tl-name">
              <b>{i + 1}</b>
              <span>{f.jp}</span>
            </span>
          </button>
        );
      })}
      {formations.map((f, i) => (
        <div
          key={f._uid}
          className={i === selectedIndex ? 'tl-grip on' : 'tl-grip'}
          role="slider"
          tabIndex={i === selectedIndex ? 0 : -1}
          aria-label={`${f.jp}の長さ`}
          aria-valuemin={LIMITS.dur.min}
          aria-valuemax={longestDur(f.dur)}
          aria-valuenow={Math.round(f.dur)}
          aria-valuetext={`${fmtSeconds(f.dur)} 秒`}
          title={`${f.jp}の長さ（ドラッグ、または←→）`}
          style={
            {
              left: percent(starts[i]! + f.dur, totalDur),
              '--grip': percent(f.dur * GRIP_SHARE, totalDur),
            } as CSSProperties
          }
          onPointerDown={(e) => onGripDown(e, i)}
          onPointerMove={onGripMove}
          onPointerUp={onGripUp}
          onPointerCancel={onGripUp}
          onFocus={() => (focusDur.current = f.dur)}
          onKeyDown={(e) => onGripKeyDown(e, i)}
        />
      ))}
    </div>
  );
});

/** 目盛り・演目の帯・音源を同じ時間軸に並べる。目盛りの上を押すかなぞると、その時刻へ移る */
export const Timeline = memo(function Timeline({
  formations,
  starts,
  totalDur,
  selectedIndex,
  time,
  bpm,
  zoom = 1,
  onSelect,
  onSeek,
  onSetDur,
  children,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrubRef = useRef(false);
  /** 見えている幅（px）。0 はまだ分からない */
  const [viewW, setViewW] = useState(0);
  /** 長さを変えている間は縮尺を止める。総尺につれて縮むと、つまみが指から離れていく */
  const [frozenTotal, setFrozenTotal] = useState<number | null>(null);
  const scaleTotal = frozenTotal ?? totalDur;
  const widthPx = viewW * zoom * (scaleTotal > 0 ? totalDur / scaleTotal : 1);
  const pxPerSec = scaleTotal > 0 ? (viewW * zoom) / scaleTotal : 0;

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const read = () => {
      const { paddingLeft, paddingRight } = getComputedStyle(el);
      setViewW(el.clientWidth - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0));
    };
    read();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);

  const totalRef = useRef(totalDur);
  useEffect(() => {
    totalRef.current = totalDur;
  }, [totalDur]);
  const onDragging = useMemo(
    () => (on: boolean) => setFrozenTotal(on ? totalRef.current : null),
    []
  );

  // 拡大しているとき、再生位置が見えている範囲の端から出たら送る。利用者が自分で送った先からは引き戻さない
  const lastX = useRef(0);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom <= 1 || viewW === 0 || frozenTotal !== null) return;
    const x = (time / Math.max(1, totalDur)) * widthPx;
    const inside = (p: number) => p >= el.scrollLeft - 2 && p <= el.scrollLeft + viewW + 2;
    if (!inside(x) && inside(lastX.current)) el.scrollLeft = x - viewW * 0.1;
    lastX.current = x;
  }, [time, totalDur, widthPx, viewW, zoom, frozenTotal]);

  // 選んだ演目の帯が見えていなければ、見える所まで送る
  const startsRef = useRef(starts);
  useEffect(() => {
    startsRef.current = starts;
  }, [starts]);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || zoom <= 1 || viewW === 0) return;
    const x = ((startsRef.current[selectedIndex] ?? 0) / Math.max(1, totalRef.current)) * widthPx;
    if (x < el.scrollLeft || x > el.scrollLeft + viewW * 0.8) el.scrollLeft = x - viewW * 0.1;
    // 縮尺が変わったときも、選んでいる演目を見失わないように送り直す
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndex, zoom, viewW]);

  const scrub = (clientX: number) => {
    const box = bodyRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    onSeek(clamp((clientX - box.left) / box.width, 0, 0.9999) * totalDur);
  };

  return (
    <div className="tl-scroll" ref={scrollRef}>
      <div
        className="tl-body"
        ref={bodyRef}
        style={{ width: `${zoom * 100 * (scaleTotal > 0 ? totalDur / scaleTotal : 1)}%` }}
      >
        <BeatGrid totalDur={totalDur} bpm={bpm} pxPerSec={pxPerSec} />
        <div
          className="tl-ruler"
          aria-hidden="true"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            scrubRef.current = true;
            scrub(e.clientX);
          }}
          onPointerMove={(e) => scrubRef.current && scrub(e.clientX)}
          onPointerUp={() => (scrubRef.current = false)}
          onPointerCancel={() => (scrubRef.current = false)}
        >
          <Ticks totalDur={totalDur} pxPerSec={pxPerSec} />
        </div>
        <Blocks
          formations={formations}
          starts={starts}
          totalDur={totalDur}
          selectedIndex={selectedIndex}
          bpm={bpm}
          onSelect={onSelect}
          onSeek={onSeek}
          onSetDur={onSetDur}
          onDragging={onDragging}
        />
        {children}
        <div className="tl-playhead" style={{ left: percent(time, totalDur) }} aria-hidden="true" />
      </div>
    </div>
  );
});
