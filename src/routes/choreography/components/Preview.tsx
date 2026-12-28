import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import type { EditableFormation } from '~/types/formations';
import type { ClockRef } from '../clock';
import { drawFrame, type Stage, stageSteps } from '../drawFrame';
import { makePace } from '../pace';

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
/** 舞台（背景と海）を作るときに、1 度に続ける時間（ミリ秒）。その合間に、画面の表示と操作に応える */
const SLICE_MS = 12;

/**
 * 観客席から見た舞台を、2D の canvas に描くプレビュー（three は観賞ページだけが読む）。
 *
 * React の再レンダリングとは切り離し、自前の requestAnimationFrame で描く。一時停止中は、演目が変わったときと
 * シーク（clock の version が上がったとき）だけ描き直す。大きさは ResizeObserver で変わったときだけ取り直す。
 * 舞台は、ページの最初の表示を待たせないよう、そのあとで少しずつ作る。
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
    /** 作っている、または作り終えた舞台の大きさ */
    let size = '';
    let building = 0;

    const build = () => {
      const w = Math.round(c.clientWidth);
      const h = Math.round(c.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      const next = [w, h, dpr].join();
      if (w < 1 || h < 1 || next === size) return;
      size = next;
      window.clearTimeout(building); // 前の大きさで作りかけていた物は捨てる
      const steps = stageSteps(w, h, dpr);
      const go = () => {
        const end = performance.now() + SLICE_MS;
        let step = steps.next();
        while (!step.done && performance.now() < end) step = steps.next();
        if (!step.done) {
          building = window.setTimeout(go);
          return;
        }
        stage = step.value;
        dirtyRef.current = true;
      };
      building = window.setTimeout(go);
    };
    let settle = 0;
    const onResize = () => {
      window.clearTimeout(settle);
      settle = window.setTimeout(build, SETTLE_MS);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(c);

    const pace = makePace();
    // canvas を塗る処理の一部は requestAnimationFrame のあとに続くので、次の仕事が始まるまでを 1 コマの時間とする
    const { port1: painted, port2: paint } = new MessageChannel();
    let begun = 0;
    painted.onmessage = () => pace.took(performance.now() - begun);

    let raf = 0;
    let seen = -1;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const p = propsRef.current;
      const clock = clockRef.current;
      if (!stage || (!p.playing && !dirtyRef.current && clock.version === seen)) return;
      if (!pace.ready(now)) return;
      dirtyRef.current = false;
      seen = clock.version;
      begun = performance.now();
      // canvas は大きさを変えると真っ黒になるので、描く直前に合わせる
      const width = Math.round(stage.view.w * stage.dpr);
      const height = Math.round(stage.view.h * stage.dpr);
      if (c.width !== width || c.height !== height) {
        c.width = width;
        c.height = height;
        c.style.visibility = 'visible';
      }
      drawFrame(ctx, stage, p.formations, p.starts, clock.time, p.still);
      paint.postMessage(null);
    };
    // 最初の表示の直前に大きさを測り、表示のあとで作り始める
    raf = requestAnimationFrame((now) => {
      build();
      loop(now);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(settle);
      window.clearTimeout(building);
      ro?.disconnect();
      painted.close();
    };
  }, [clockRef]);

  // 最初の 1 コマを描くまでは隠して、後ろの空と海の色（choreography.css）を見せる
  return (
    <canvas
      ref={canvasRef}
      width={0}
      height={0}
      style={{ visibility: 'hidden' }}
      aria-hidden="true"
    />
  );
});
