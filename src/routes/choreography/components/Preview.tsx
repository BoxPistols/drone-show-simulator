import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { EditableFormation } from '~/types/formations';
import type { ClockRef } from '../clock';
import { drawFrame, makeStage, type Stage } from '../drawFrame';

interface Props {
  formations: readonly EditableFormation[];
  starts: readonly number[];
  /** 再生位置（秒）。React の state を通さず毎フレーム読む */
  clockRef: ClockRef;
  playing: boolean;
  /** 動きを減らす設定。見る向きを左右へ振らず、海の波も止める */
  still: boolean;
}

/** canvas の細かさの上限（CSS の 1px あたりの画素）。光点はにじんだ絵なので、これ以上は見分けられない */
const MAX_DPR = 1.5;
/** 大きさがこれだけの間（ミリ秒）変わらなくなったら、背景を焼き直す。変わり続けている間は、前の絵を伸び縮みさせて見せる */
const SETTLE_MS = 120;

/**
 * 観客席から見た舞台を、2D の canvas に描くプレビュー（three は観賞ページだけが読む）。
 *
 * React の再レンダリングとは切り離し、自前の requestAnimationFrame で描く。一時停止中は、演目が変わったときと
 * シーク（clock の version が上がったとき）だけ描き直す。大きさは ResizeObserver で変わったときだけ取り直す。
 */
export const Preview = memo(function Preview({
  formations,
  starts,
  clockRef,
  playing,
  still,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef({ formations, starts, playing, still });
  const dirtyRef = useRef(true);
  // 確定した props だけを描画ループに見せる（render 中に ref へ書かない）
  useLayoutEffect(() => {
    propsRef.current = { formations, starts, playing, still };
    dirtyRef.current = true;
  }, [formations, starts, playing, still]);

  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext('2d', { alpha: false });
    if (!c || !ctx) return;
    let stage: Stage | null = null;

    const resize = () => {
      const w = Math.round(c.clientWidth);
      const h = Math.round(c.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      if (w < 1 || h < 1) return;
      if (stage && stage.view.w === w && stage.view.h === h && stage.dpr === dpr) return;
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      stage = makeStage(w, h, dpr);
      dirtyRef.current = true;
    };
    resize();
    let settle = 0;
    const onResize = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(resize, SETTLE_MS);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(c);

    let raf = 0;
    let seen = -1;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const p = propsRef.current;
      const clock = clockRef.current;
      if (!stage || (!p.playing && !dirtyRef.current && clock.version === seen)) return;
      dirtyRef.current = false;
      seen = clock.version;
      drawFrame(ctx, stage, p.formations, p.starts, clock.time, p.still);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      ro?.disconnect();
    };
  }, [clockRef]);

  return <canvas ref={canvasRef} aria-hidden="true" />;
});
