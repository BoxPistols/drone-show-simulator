import { useEffect } from 'react';
import * as THREE from 'three';
import { useLatestRef } from '~/hooks/useLatestRef';
import { DRONE_COUNT, FORMATIONS, SKIES, TOTAL_TIME } from '~/lib/formations';
import type { SkyKey } from '~/types/formations';
import type { WebglFailure } from '../browser';
import { pickNearestPoint, pickRadiusFor, projectPoint } from '../picking';
import { createPipBudget } from '../pip';
import type { DroneCoord, HudInfo, ShowState } from '../types';
import { listenCameraKeys } from './cameraKeys';
import { createCameraRig, seatHorizon, type StageInset } from './cameraRig';
import { createFlock, formationAt } from './flock';
import { createLabels, type LabelItem } from './labels';
import { createPipRenderer } from './pipRenderer';
import { listenPointer, type PointerHandlers } from './pointerInput';
import { dprCap, sceneQuality } from './quality';
import { createRenderer, shadersReady } from './renderer';
import { createResolutionController, GAP_MS, LONGEST_FRAME_MS } from './resolution';
import { createStage } from './stage';

export interface ShowHandle {
  /** 現在の見た目を PNG の data URL で返す。描画できない環境では null */
  capture: () => string | null;
}

interface Options {
  /** 毎フレーム読む生の状態。依存配列には入れない */
  stateRef: React.MutableRefObject<ShowState>;
  /** 再生位置が次の演目に入ったとき */
  onFormationChange: (idx: number) => void;
  /** HUD 用の数値。約 5 回/秒 */
  onHudTick: (info: HudInfo) => void;
  /** 解像度を下げ切っても間に合わないとき。軽量モードへ切り替える合図 */
  onAutoLite: () => void;
  /** WebGL が使えないときと、途中で描画が止まったまま戻らないとき。理由の見立てを添える。戻ったら null */
  onUnavailable: (failure: WebglFailure | null) => void;
  /** スクリーンショット用の操作口 */
  handleRef: React.MutableRefObject<ShowHandle | null>;
  /** 3D 画面の点をクリック / タップしたとき。`add` は Shift を押していたか（小窓に追加） */
  onPickDrone: (index: number, opts: { add: boolean }) => void;
  /** 負荷に応じて小窓の間引きの段が変わったとき（数と更新間隔は pipLevel() で求める） */
  onPipLevel: (level: number) => void;
  /** 小窓の機体の現在位置。HUD と同じ約 5 回/秒、小窓があるときだけ */
  onPipCoords: (coords: DroneCoord[]) => void;
  /** 操作の部品が隠している右と下の幅（CSS ピクセル）。その分だけ舞台の中心をずらす。既定は 0 */
  stageInset?: StageInset;
}

/** 1 回の描画で進める時間の上限（秒）。これより長く止まっていたら、続きは飛ばさずに遅らせる */
const MAX_STEP = 0.25;
/** HUD を更新する間隔（ms） */
const HUD_MS = 200;
/** シェーダーの準備を待つ時間の上限（ms）。これを過ぎたら、終わっていなくても描き始める */
const COMPILE_MS = 5000;
/** 途中で失われた WebGL の context が戻るのを待つ時間（ms）。ふつうは 1 秒ほどで戻る。過ぎたら、止まったことを知らせる */
const LOST_MS = 4000;
/** 機体の無い所を続けて 2 回押したとみなす、間の時間（ms）と、ずれ（CSS ピクセル） */
const TWICE_MS = 400;
const TWICE_PX = 40;
const NO_INSET: StageInset = { right: 0, bottom: 0 };

/** 画面の色（#rrggbb）を k 倍に暗くする */
const dim = (hex: string, k: number) =>
  `#${[1, 3, 5]
    .map((i) =>
      Math.round(parseInt(hex.slice(i, i + 2), 16) * k)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;

/** 最初の 1 枚が描けるまでと、WebGL を使えないときに見える空と海。色と水平線の高さは舞台に合わせる */
function paintFallbackSky(key: SkyKey, inset: StageInset) {
  const bg = document.getElementById('stars-bg');
  if (!bg) return;
  const [top, middle, low] = SKIES[key].bg;
  const at = seatHorizon(window.innerWidth, window.innerHeight, inset) * 100;
  const line = `${at.toFixed(1)}%`;
  // 海は空を映して暗くなる。水平線では低い空の 0.85 倍、手前では高い空の 0.7 倍（舞台の海を測って決めた値）
  bg.style.background = `linear-gradient(${top}, ${middle} ${(at * 0.62).toFixed(1)}%, ${low} ${line}, ${dim(low, 0.85)} ${line}, ${dim(top, 0.7)})`;
}

/**
 * 舞台を作って描き始め、片付ける関数を返す。
 *
 * ここは「いつ・何を描き直すか」だけを決める。機体の動きは flock.ts、カメラは cameraRig.ts、
 * 絵の中身は stage.ts（空と海と街は scene/）が受け持つ。
 *
 * 軽さのための方針:
 * - 解像度は 1.5 倍を上限に、フレーム時間を見て自動で下げる（下限 0.75）。下限でも遅ければ軽量モードを要求
 * - 小窓があるときは、先に小窓を間引く
 * - タブが隠れたら止まる。一時停止中は、カメラと機体が止まった時点で描画もやめる
 */
function startShow(
  canvasRoot: HTMLDivElement,
  optsRef: React.MutableRefObject<Options>
): (() => void) | undefined {
  // handleRef は親の useRef なので同じオブジェクトのまま。cleanup でも安全に触れるよう先に取っておく
  const handleRef = optsRef.current.handleRef;
  const initial = optsRef.current.stateRef.current;

  const made = createRenderer();
  if (!(made instanceof THREE.WebGLRenderer)) {
    optsRef.current.onUnavailable(made);
    return;
  }
  const renderer = made;
  renderer.setClearColor(0x000000, 1);
  /** 最初の 1 枚を描くときに画面へ置く（描く前の canvas で、後ろの空を隠さないように） */
  const el = renderer.domElement;

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 2000);
  const stage = createStage(reducedMotion);
  const flock = createFlock(initial.showTime, initial.palette, !reducedMotion);
  stage.sync(flock, 0); // 残像の設定を付けて始めても、原点からの筋が出ないように、最初の位置を先に渡す
  const pips = createPipRenderer(renderer);
  const labels = createLabels(canvasRoot);
  const pipBudget = createPipBudget({}, performance.now());

  // ---- 描画領域と解像度 ----
  let cap = dprCap(window.devicePixelRatio, initial.lite);
  const resolution = createResolutionController({ cap }, performance.now());
  let dpr = resolution.dpr;
  /** 描画領域の CSS ピクセル */
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  const rig = createCameraRig(
    viewW,
    viewH,
    {
      mode: initial.camera,
      formation: initial.formationIndex,
      inset: optsRef.current.stageInset ?? NO_INSET,
    },
    reducedMotion
  );
  let needsRender = true;
  /** 大きさを合わせ直す必要があるか。描く直前に反映する（描いたあとに canvas の大きさを変えると、その回は真っ黒になる） */
  let sizeDue = false;
  function applySize() {
    sizeDue = false;
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    renderer.setPixelRatio(dpr);
    renderer.setSize(viewW, viewH);
    camera.aspect = viewW / viewH;
    rig.setView(viewW, viewH);
    needsRender = true;
  }
  function applyLite(lite: boolean) {
    // 切り替えたら新しい上限から測り直す（軽量モードを切ったときに、下げたままの解像度で居続けないように）
    cap = dprCap(window.devicePixelRatio, lite);
    dpr = resolution.setCap(cap, performance.now());
    stage.setQuality(sceneQuality(dpr, cap, lite));
    applySize();
  }

  // ---- 前回から変わったものだけを反映する ----
  let last: ShowState | null = null;
  let lastInset: StageInset | null = null;
  let lastShowTime = initial.showTime;
  let lastPlaying = initial.playing;
  /** 群れの色を作り直す必要があるか */
  let recolor = true;
  function applyChanges(state: ShowState, inset: StageInset) {
    if (state.sky !== last?.sky) {
      paintFallbackSky(state.sky, inset);
      stage.setSky(state.sky);
      needsRender = true;
    }
    if (state.palette !== last?.palette) {
      flock.setPalette(state.palette);
      recolor = true;
    }
    // 利用者が自分で軽量モードを切ったあとは、自動では戻さない（controller が合図を一度しか出さない）
    if (state.lite !== last?.lite) applyLite(state.lite);
    if (
      state.droneSize !== last?.droneSize ||
      state.glow !== last?.glow ||
      state.trails !== last?.trails
    ) {
      stage.setLook({ size: state.droneSize, glow: state.glow, trails: state.trails });
      needsRender = true;
    }
    if (state.wire !== (last?.wire ?? false)) {
      stage.setWire(state.wire);
      needsRender = true;
    }
    if (last && state.camera !== last.camera) stage.cut();
    if (inset.right !== lastInset?.right || inset.bottom !== lastInset?.bottom) {
      rig.setInset(inset);
      lastInset = { ...inset };
    }
    // stateRef の中身は書き換えられることがあるので、写しを取っておく
    last = { ...state };
  }

  // ---- 操作 ----
  const mode = () => optsRef.current.stateRef.current.camera;
  /** 乗っている機体。機体目線でなければ -1 */
  const hostOf = (s: ShowState) =>
    s.camera !== 'drone' ? -1 : s.povIndex >= 0 && s.povIndex < DRONE_COUNT ? s.povIndex : 0;
  const viewProj = new THREE.Matrix4();
  const refreshViewProj = () => {
    camera.updateMatrixWorld();
    viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  };
  /** 画面上の (x, y) に近い機体。乗っている機体は除く */
  const pickAt = (x: number, y: number, pointerType: string) => {
    refreshViewProj();
    const r = el.getBoundingClientRect();
    return pickNearestPoint(
      flock.positions,
      viewProj.elements,
      r.width,
      r.height,
      x - r.left,
      y - r.top,
      pickRadiusFor(pointerType),
      hostOf(optsRef.current.stateRef.current)
    );
  };
  const steer: Pick<PointerHandlers, 'onDrag' | 'onZoom'> = {
    onDrag: (dx, dy) => rig.drag(dx, dy, mode()),
    onZoom: (ratio) => rig.zoom(ratio, mode()),
  };
  const stopKeys = listenCameraKeys({ ...steer, onHome: () => rig.recenter() });
  /** 最後に、機体の無い所を押した時刻と場所 */
  let missed = { at: -Infinity, x: 0, y: 0 };
  const pointer = listenPointer(el, {
    ...steer,
    onTap: ({ x, y, pointerType, shiftKey }) => {
      const index = pickAt(x, y, pointerType);
      if (index >= 0) {
        optsRef.current.onPickDrone(index, { add: shiftKey });
        return;
      }
      const at = performance.now();
      const twice = at - missed.at < TWICE_MS && Math.hypot(x - missed.x, y - missed.y) < TWICE_PX;
      if (twice) rig.recenter();
      missed = { at: twice ? -Infinity : at, x, y };
    },
  });
  let hoverIndex = -1;
  let labelsDirty = true;

  // ---- 1 枚描く ----
  /** 海の波や星のまたたきを進める秒。再生中だけ進む */
  let elapsed = 0;
  const lookAt = new THREE.Vector3();
  function aimCamera() {
    const { position, dir, fov } = rig.pose;
    camera.position.set(...position);
    camera.lookAt(lookAt.set(...dir).add(camera.position));
    camera.fov = fov;
    // 舞台の中心を、操作の部品に隠れていない範囲の中心へずらす（updateProjectionMatrix も中で呼ばれる）
    camera.setViewOffset(viewW, viewH, rig.shift.x, rig.shift.y, viewW, viewH);
  }
  /** dt は前回から群れを進めた時間（秒）。小窓は間引いて描くので、向きの計算に使う */
  function render(allPips = false, dt = Infinity) {
    renderer.setRenderTarget(null);
    renderer.setViewport(0, 0, viewW, viewH);
    stage.draw(renderer, camera, viewH * dpr, elapsed, false);
    const count = pips.indices.length;
    if (count === 0) return;
    pips.update({
      positions: flock.positions,
      center: stage.center,
      interval: pipBudget.current(count).interval,
      all: allPips,
      dt,
      draw: (cam, heightPx) => stage.draw(renderer, cam, heightPx, elapsed, true),
    });
    pips.paste(viewH);
    renderer.setViewport(0, 0, viewW, viewH);
  }
  function updateLabels(state: ShowState) {
    const items: LabelItem[] = pips.indices
      .filter((index) => index !== hoverIndex)
      .map((index) => ({ index, kind: 'pip' as const }));
    if (hoverIndex >= 0) items.unshift({ index: hoverIndex, kind: 'hover' });
    const host = hostOf(state);
    if (items.length > 0) refreshViewProj();
    const p = flock.positions;
    labels.update(
      items,
      (i) =>
        i === host
          ? null
          : projectPoint(viewProj.elements, p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!, viewW, viewH),
      { width: viewW, height: viewH }
    );
  }

  // ---- 描画ループ ----
  let lastNow = performance.now();
  let lastHud = 0;
  let fps = 60;
  /** 前回の HUD 更新から描画したか。止まっているときは HUD も更新しない（React の再レンダリングを起こさない） */
  let renderedSinceHud = true;
  let rafId = 0;
  /** シェーダーの準備を始めた時刻（ms）と、描き始めたか。待つ間も、操作の部品は先に出て動く */
  const compiledFrom = performance.now();
  let started = false;
  /** 座標を求めてある演目の数 */
  let prepared = 0;
  /** WebGL の context が失われてから経った時間（ms）。失われていなければ null */
  let lostFor: number | null = null;

  function frame(now: number) {
    rafId = requestAnimationFrame(frame);
    if (!started) {
      if (!shadersReady(renderer) && now - compiledFrom < COMPILE_MS) return;
      started = true;
      lastNow = now;
      canvasRoot.prepend(el);
    }
    const dtMs = now - lastNow;
    const dt = Math.min(MAX_STEP, Math.max(0, dtMs / 1000));
    lastNow = now;
    const opts = optsRef.current;
    if (lostFor !== null) {
      const before = lostFor;
      lostFor += dt * 1000;
      if (before < LOST_MS && lostFor >= LOST_MS) opts.onUnavailable({ kind: 'lost', detail: '' });
    }
    const state = opts.stateRef.current;
    applyChanges(state, opts.stageInset ?? NO_INSET);
    if (sizeDue) {
      // ブラウザの拡大表示や別の画面への移動で画素比が変わったら、解像度の上限から決め直す
      if (dprCap(window.devicePixelRatio, state.lite) !== cap) applyLite(state.lite);
      else applySize();
    }

    // ---- 再生位置と群れ ----
    // 1 倍より速い再生では、シークの合流も同じ倍率で早める（次の演目に間に合うように）
    const pace = state.playing ? Math.max(1, state.speed) : 1;
    if (state.showTime !== lastShowTime) {
      flock.seek(state.showTime, lastPlaying ? Math.min(1, state.speed) : 0);
    }
    if (state.playing) {
      state.showTime = (state.showTime + dt * state.speed) % TOTAL_TIME;
      const index = formationAt(state.showTime);
      if (index !== state.formationIndex) {
        state.formationIndex = index;
        opts.onFormationChange(index);
      }
      elapsed += dt;
    }
    lastShowTime = state.showTime;
    lastPlaying = state.playing;
    const flying = state.playing || flock.busy || recolor;
    if (flying) {
      flock.update(state.showTime, dt * pace);
      stage.sync(flock, dt * pace);
      recolor = false;
      needsRender = true;
    }

    // ---- カメラ ----
    const host = hostOf(state);
    stage.setHost(host);
    const p = flock.positions;
    const at = Math.max(0, host) * 3;
    const moved = rig.update({
      mode: state.camera,
      rotate: state.rotate,
      playing: state.playing,
      held: pointer.held,
      formation: state.formationIndex,
      hostId: host,
      host: [p[at]!, p[at + 1]!, p[at + 2]!],
      center: [stage.center.x, stage.center.y, stage.center.z],
      flock: flying ? p : undefined,
      dt,
    });
    if (moved) needsRender = true;
    if (stage.step(dt)) needsRender = true;
    if (needsRender) aimCamera();

    // ---- 小窓 ----
    const wanted = state.pips.length;
    if (pips.sync(state.pips, pipBudget.current(wanted).allowed, dpr)) needsRender = true;

    // ---- マウスを乗せた機体 ----
    const { hover } = pointer;
    if (pointer.takeHoverChange() || (hover && needsRender)) {
      const next = hover ? pickAt(hover.x, hover.y, 'mouse') : -1;
      if (next !== hoverIndex) {
        hoverIndex = next;
        labelsDirty = true;
        if (!pointer.pressed) el.style.cursor = next >= 0 ? 'pointer' : 'grab';
      }
    }

    // ---- 描く ----
    if (needsRender) {
      render(false, flying ? dt * pace : Infinity);
      needsRender = false;
      renderedSinceHud = true;
      labelsDirty = true;
      if (dtMs > 0 && dtMs < GAP_MS) fps += (1000 / dtMs - fps) * 0.1;
      if (state.playing) watchLoad(dtMs, now, wanted, state, opts);
    } else {
      resolution.observe(dtMs);
    }
    if (labelsDirty) {
      updateLabels(state);
      labelsDirty = false;
    }
    if (renderedSinceHud && now - lastHud >= HUD_MS) {
      lastHud = now;
      renderedSinceHud = false;
      tellHud(state, opts);
      // 残りの演目の座標は、描き始めたあとに 1 つずつ求めておく（まとめて求めると、始まりや切り替えで画面が止まる）
      if (prepared < FORMATIONS.length) void FORMATIONS[prepared++]!.targets;
    }
  }

  /** 重いときは小窓を先に落とす。小窓がもう減らせないときだけ、本体の解像度を調整する */
  function watchLoad(dtMs: number, now: number, wanted: number, state: ShowState, opts: Options) {
    if (dtMs >= GAP_MS) return;
    const pipsCanDrop = pipBudget.canDegrade(wanted);
    const ms = Math.min(dtMs, LONGEST_FRAME_MS);
    if (pipBudget.push(ms, now, wanted)) opts.onPipLevel(pipBudget.level);
    if (pipsCanDrop) return;
    const action = resolution.push(dtMs, now);
    if (action.type === 'dpr') {
      dpr = action.dpr;
      stage.setQuality(sceneQuality(dpr, cap, state.lite));
      sizeDue = true;
    } else if (action.type === 'lite' && !state.lite) {
      opts.onAutoLite();
    }
  }

  function tellHud(state: ShowState, opts: Options) {
    opts.onHudTick({
      time: state.showTime,
      fps: state.playing ? Math.round(fps) : 0,
      dpr,
    });
    const p = flock.positions;
    if (pips.indices.length > 0) {
      opts.onPipCoords(
        pips.indices.map((index) => ({
          index,
          x: p[index * 3]!,
          y: p[index * 3 + 1]!,
          z: p[index * 3 + 2]!,
        }))
      );
    }
  }

  applyChanges(initial, optsRef.current.stageInset ?? NO_INSET);
  stage.compile(renderer, camera);
  rafId = requestAnimationFrame(frame);

  // 隠れたタブでは requestAnimationFrame が止まる。戻ったときに時間が飛ばないよう基準を取り直す
  const onVisibility = () => {
    if (document.hidden) return;
    lastNow = performance.now();
    needsRender = true;
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(frame);
  };
  const onResize = () => {
    sizeDue = true;
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  // GPU の都合で失われた context が戻ったら、止まっているときも描き直す（資源は three が作り直す）
  el.addEventListener('webglcontextlost', () => {
    lostFor = 0;
    el.style.visibility = 'hidden'; // ブラウザは失われた canvas を灰色で塗るので、後ろの空と海を見せる
  });
  el.addEventListener('webglcontextrestored', () => {
    if (lostFor !== null && lostFor >= LOST_MS) optsRef.current.onUnavailable(null);
    lostFor = null;
    el.style.visibility = '';
    render(true);
  });

  handleRef.current = {
    capture: () => {
      // 失われている間に読み出すと、空の絵が成功したように返ってくる
      if (renderer.getContext().isContextLost()) return null;
      try {
        // 保存する絵に操作の部品は写らないので、舞台の中心をずらさずに描く。
        // preserveDrawingBuffer を切っているので、描いた直後の同じタスク内で読み出す
        camera.clearViewOffset();
        render(true);
        return el.toDataURL('image/png');
      } catch {
        return null;
      } finally {
        // 画面を、ずらした絵に戻す。一時停止中は次の描画が来ないので、ここで描き直す
        aimCamera();
        render(true);
      }
    },
  };

  return () => {
    handleRef.current = null;
    cancelAnimationFrame(rafId);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('resize', onResize);
    stopKeys();
    pointer.dispose();
    labels.dispose();
    pips.dispose();
    stage.dispose();
    el.remove();
    renderer.dispose();
    // dispose() は context を解放しない。画面の移動で何度作っても上限に当たらないよう、明示的に失わせる
    renderer.forceContextLoss();
  };
}

/**
 * 観賞ページの 3D の舞台。canvasRoot だけを依存にした useEffect の中で動き、
 * 状態は stateRef から毎フレーム読むので React の再レンダリングでは WebGL 資源を作り直さない。
 */
export function useDroneShow(canvasRoot: HTMLDivElement | null, options: Options): void {
  const optsRef = useLatestRef(options);

  useEffect(() => {
    if (!canvasRoot) return;
    const { stateRef, stageInset } = optsRef.current;
    paintFallbackSky(stateRef.current.sky, stageInset ?? NO_INSET);
    let stop: (() => void) | undefined;
    // 舞台を作る間と最初の 1 枚を描く間は、画面が止まる。操作の部品を先に画面へ出してから始める
    // （1 回目の呼び出しは部品が画面に出る直前、2 回目はその次）
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => {
        stop = startShow(canvasRoot, optsRef);
      });
    });
    return () => {
      cancelAnimationFrame(id);
      stop?.();
    };
  }, [canvasRoot, optsRef]);
}
