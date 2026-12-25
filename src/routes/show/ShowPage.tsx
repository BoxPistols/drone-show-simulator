import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { useSearchParams } from 'react-router-dom';
import { fileStamp } from '~/hooks/download';
import { useLatestRef } from '~/hooks/useLatestRef';
import { usePersistedState } from '~/hooks/usePersistedState';
import { useToast } from '~/hooks/useToast';
import { droneIdFromIndex } from '~/lib/droneId';
import { DRONE_COUNT, FORMATIONS, TOTAL_TIME } from '~/lib/formations';
import type { PaletteKey, SkyKey } from '~/types/formations';
import type { WebglFailure } from './browser';
import { ChromeTop } from './components/ChromeTop';
import { DroneStrip } from './components/DroneStrip';
import { hudLayout, toastPlace, type ToastPlace } from './components/hudLayout';
import { KeyboardHints } from './components/KeyboardHints';
import { PipViews } from './components/PipViews';
import type { ShortcutCommand } from './components/shortcuts';
import { createStore } from './components/store';
import { TransportBar } from './components/TransportBar';
import { TweaksPanel } from './components/TweaksPanel';
import { useDroneViews } from './components/useDroneViews';
import { useFullscreen } from './components/useFullscreen';
import { useHudVisibility } from './components/useHudVisibility';
import { useShortcuts } from './components/useShortcuts';
import { useViewport } from './components/useViewport';
import { WebglNotice } from './components/WebglNotice';
import { useAmbientMusic } from './hooks/useAmbientMusic';
import { type ShowHandle, useDroneShow } from './hooks/useDroneShow';
import { MAX_PIPS, maxPipsFor, pipLayout, pipLevel } from './pip';
import { nextCameraMode } from './pov';
import { isPrefs, PREFS_VERSION, prefsReducer, type SavedPrefs, withDefaults } from './prefs';
import {
  type CameraMode,
  DEFAULT_PREFS,
  type DroneCoord,
  type HudInfo,
  type PipView,
  type ShowPrefs,
  type ShowState,
  SPEED_STEPS,
  type SpeedStep,
  type ToggleKey,
} from './types';
import { fmtSpeed, nearestSpeed } from './utils';
import { parseViewParams, writeViewParams } from './viewParams';
import './show.css';

const NO_PIPS: readonly PipView[] = [];
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';

const PREFS_KEY = 'astra-flock-prefs';
/** 一度だけ出す案内のうち、もう出したもの */
interface Told {
  /** 舞台の触り方 */
  stage?: boolean;
  /** 機体に乗ったときの、戻り方 */
  ride?: boolean;
}
const isTold = (v: unknown): v is Told => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 「動きを減らす」設定の人が初めて開いたときは、自動の回転を切っておく。自分で入れたら、その設定を保つ */
function startsStill(): boolean {
  if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  try {
    return localStorage.getItem(PREFS_KEY) === null;
  } catch {
    return true;
  }
}

export function ShowPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const probeRef = useRef<HTMLDivElement>(null);
  /** 設定を開くのに押したボタン。閉じたらフォーカスを返す */
  const openerRef = useRef<HTMLElement | null>(null);
  const [canvasRoot, setCanvasRoot] = useState<HTMLDivElement | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  // ?pov= と ?pip= は最初の 1 回だけ読む。以後は画面の状態から URL へ書き戻す（共有用）
  const [urlView] = useState(() => parseViewParams(searchParams));
  const { show: showToast } = useToast();

  // ---- 設定（URL > 保存した値 > 既定） ----
  const [persistedPrefs, setPersistedPrefs] = usePersistedState<SavedPrefs>(
    PREFS_KEY,
    DEFAULT_PREFS,
    isPrefs
  );
  const [saved] = useState<ShowPrefs>(() => {
    const p = withDefaults(persistedPrefs);
    return {
      ...p,
      rotate: p.rotate && !startsStill(),
      // 乗っていた機体までは保存しないので、機体目線では始めない（知らない機体に乗ってしまう）
      camera: p.camera === 'drone' ? 'orbit' : p.camera,
    };
  });
  const [initial] = useState<ShowPrefs>(() => {
    const sp = parseFloat(searchParams.get('speed') ?? '');
    const speedFromUrl: SpeedStep | null = Number.isFinite(sp) && sp > 0 ? nearestSpeed(sp) : null;
    return {
      ...saved,
      ...(speedFromUrl !== null ? { speed: speedFromUrl } : {}),
      ...(urlView.pov !== null ? { camera: 'drone' as const } : {}),
    };
  });
  const [prefs, dispatch] = useReducer(prefsReducer, initial);
  const prefsRef = useLatestRef(prefs);
  /** 利用者が速さを選んだか。選ぶまでは、URL（?speed=）の速さを保存しない */
  const speedChosen = useRef(false);
  useEffect(() => {
    const speed = speedChosen.current ? prefs.speed : saved.speed;
    setPersistedPrefs({ ...prefs, speed, v: PREFS_VERSION });
  }, [prefs, saved, setPersistedPrefs]);
  /** 操作が無いとき、操作欄を自動で隠すか */
  const [autoHide, setAutoHide] = usePersistedState('astra-flock-hud-autohide', true, isBool);

  // 描画が間に合わないときの自動軽量モード。今回の表示だけの状態で、保存はしない
  // （一時的に重かっただけで、次回以降もずっと画質を落としたままにしないため）
  const [autoLite, setAutoLite] = useState(false);
  const effectiveLite = prefs.lite || autoLite;
  const effectiveLiteRef = useLatestRef(effectiveLite);
  const effectivePrefs = useMemo(() => ({ ...prefs, lite: effectiveLite }), [prefs, effectiveLite]);

  // ---- 舞台のループが毎フレーム読む生の状態 ----
  const [initialAct] = useState(() => {
    const f = parseInt(searchParams.get('f') ?? '', 10);
    return Number.isInteger(f) && f >= 0 && f < FORMATIONS.length ? f : 0;
  });
  const stateRef = useRef<ShowState>({
    ...initial,
    formationIndex: initialAct,
    showTime: FORMATIONS[initialAct]!.start + 0.01,
    playing: true,
    povIndex: urlView.pov ?? -1,
    pips: NO_PIPS,
  });
  useEffect(() => {
    stateRef.current = { ...stateRef.current, ...effectivePrefs };
  }, [effectivePrefs]);

  // ---- ループから戻ってくる表示用の状態 ----
  // 約 5 回/秒 変わる値は state にせず store に置き、使う部品だけが描き直す
  const [hud] = useState(() =>
    createStore<HudInfo>({ time: FORMATIONS[initialAct]!.start, fps: 0, dpr: 1 })
  );
  /** 舞台が最初の 1 コマを描いたか */
  const [stageDrawn, setStageDrawn] = useState(false);
  const onHudTick = useCallback(
    (info: HudInfo) => {
      hud.set(info);
      setStageDrawn(true);
    },
    [hud]
  );
  const [pipCoords] = useState(() => createStore<readonly DroneCoord[]>([]));
  const [formationIndex, setFormationIndex] = useState(initialAct);
  const [playing, setPlaying] = useState(true);
  const [webglFailure, setWebglFailure] = useState<WebglFailure | null>(null);
  useEffect(() => {
    stateRef.current.playing = playing;
  }, [playing]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  // ---- 部品の置き方 ----
  const viewport = useViewport(probeRef);
  const layout = useMemo(() => hudLayout({ ...viewport, settingsOpen }), [viewport, settingsOpen]);

  // ---- 操作欄の出し入れ ----
  // 消えるまでの時間は、舞台が描けてから数える（用意に時間のかかる端末で、見つける前に消えないように）
  const visibility = useHudVisibility({
    rootRef,
    hold: !autoHide || !stageDrawn || !playing || settingsOpen || helpOpen || webglFailure !== null,
  });
  const { mode: hudMode, toggle: toggleHudMode, reveal: revealHud, isWakeTap } = visibility;
  const toldHowToShow = useRef(false);
  const toggleHud = useCallback(() => {
    if (hudMode === 'shown') {
      setSettingsOpen(false);
      // 見えなくなった部品にフォーカスを残さない
      const active = document.activeElement;
      if (active instanceof HTMLElement && rootRef.current?.contains(active)) active.blur();
      openerRef.current = null;
      if (!toldHowToShow.current) {
        toldHowToShow.current = true;
        showToast('画面を押すか H キーで、操作欄が戻ります');
      }
    }
    toggleHudMode();
  }, [hudMode, toggleHudMode, showToast]);

  // ---- 視点と小窓 ----
  const maxPips = maxPipsFor({ lite: effectiveLite, width: viewport.width });
  const setCamera = useCallback((value: CameraMode) => dispatch({ type: 'camera', value }), []);
  const currentAct = useCallback(() => stateRef.current.formationIndex, []);
  const { povIndex, pips, changeCamera, ride, step, other, addPip, removePip, promotePip } =
    useDroneViews({
      urlView,
      camera: prefs.camera,
      setCamera,
      currentAct,
      maxPips,
      lite: effectiveLite,
      notify: showToast,
    });
  useEffect(() => {
    stateRef.current.povIndex = povIndex;
  }, [povIndex]);
  const cycleCamera = useCallback(
    () => changeCamera(nextCameraMode(prefsRef.current.camera)),
    [changeCamera, prefsRef]
  );
  const backToOrbit = useCallback(() => setCamera('orbit'), [setCamera]);

  const pipViews = useMemo<readonly PipView[]>(() => {
    const wanted = pips.slice(0, maxPips);
    if (wanted.length === 0 || webglFailure !== null) return NO_PIPS;
    const rects = pipLayout({ count: wanted.length, area: layout.pips });
    return rects.map((rect, k) => ({ index: wanted[k]!, rect }));
  }, [pips, maxPips, layout, webglFailure]);
  useEffect(() => {
    stateRef.current.pips = pipViews;
  }, [pipViews]);
  // 負荷による小窓の間引きの段。0 は間引きなし
  const [pipBudgetLevel, setPipBudgetLevel] = useState(0);
  const { allowed, interval } = pipLevel(pipBudgetLevel, pipViews.length);
  const shownPips = useMemo(() => pipViews.slice(0, allowed), [pipViews, allowed]);
  useToastPlace(
    toastPlace({
      ...viewport,
      layout,
      droneView: prefs.camera === 'drone',
      pips: shownPips.map((view) => view.rect),
    })
  );
  const pipNotice = useMemo(() => {
    if (pips.length === 0) return null;
    if (effectiveLite) return '軽量モードのため小窓は表示していません';
    if (pips.length > maxPips) return `この画面幅では小窓は ${String(maxPips)} つまでです`;
    if (pipViews.length < pips.length)
      return pipViews.length === 0
        ? '画面が狭いため小窓を表示できません'
        : `画面が狭いため小窓を ${String(pipViews.length)} つだけ表示しています`;
    if (allowed < pipViews.length)
      return `描画が重いため小窓を ${String(allowed)} つに減らしています`;
    if (interval > 1) return '描画が重いため小窓の更新を間引いています';
    return null;
  }, [pips.length, effectiveLite, maxPips, pipViews.length, allowed, interval]);
  // 負荷で小窓が減ったときだけ知らせる（間隔を間引くだけなら見た目はほぼ変わらないので黙る）
  const lastAllowedRef = useRef(allowed);
  useEffect(() => {
    if (allowed < lastAllowedRef.current && allowed < pipViews.length) {
      showToast(`描画が重いため小窓を ${String(allowed)} つに減らしました`);
    }
    lastAllowedRef.current = allowed;
  }, [allowed, pipViews.length, showToast]);

  // ---- 舞台 ----
  const handleRef = useRef<ShowHandle | null>(null);
  const onAutoLite = useCallback(() => {
    setAutoLite(true);
    showToast('描画が重いため、今回の表示だけ軽量モードにしました（設定で戻せます）');
  }, [showToast]);
  // ---- 一度だけ出す案内 ----
  const [told, setTold] = usePersistedState<Told>('astra-flock-told', {}, isTold);
  const toldRef = useLatestRef(told);
  useEffect(() => {
    // 舞台が見えてから。ほかの知らせが出る開き方（機体の指定）では譲り、次に開いたときに出す
    if (!stageDrawn || toldRef.current.stage) return;
    if (urlView.pov !== null || urlView.invalidPov !== null) return;
    setTold((t) => ({ ...t, stage: true }));
    showToast('機体を押すとその目線に、ドラッグで向きが変わります');
  }, [stageDrawn, urlView, setTold, showToast, toldRef]);
  const onPickDrone = useCallback(
    (index: number, { add }: { add: boolean }) => {
      // 消えていた操作欄を呼び戻すためのタップで、機体に乗ってしまわないようにする
      if (isWakeTap()) return;
      if (add) {
        addPip(index);
        return;
      }
      ride(index);
      if (toldRef.current.ride) return;
      setTold((t) => ({ ...t, ride: true }));
      showToast(`${droneIdFromIndex(index)} の目線です。× で観客席に戻ります`);
    },
    [addPip, isWakeTap, ride, setTold, showToast, toldRef]
  );
  const showOptions = {
    stateRef,
    handleRef,
    onFormationChange: setFormationIndex,
    onHudTick,
    onAutoLite,
    onUnavailable: setWebglFailure,
    onPickDrone,
    onPipLevel: setPipBudgetLevel,
    onPipCoords: pipCoords.set,
    // 部品で隠れる幅。その分だけ舞台の中心を左上へずらす
    stageInset: layout.stageInset,
  };
  useDroneShow(canvasRoot, showOptions);

  // ---- アンビエント音楽（端末で生成。初めて入れたときだけコードを読み込む） ----
  const music = useAmbientMusic({
    enabled: prefs.music,
    volume: prefs.volume,
    playing,
    formationIndex,
  });
  const toggleMusic = useCallback(() => {
    // AudioContext は操作の中で同期的に作る必要があるので、state を待たずにここで始める
    if (!prefsRef.current.music) music.start();
    dispatch({ type: 'toggle', key: 'music' });
  }, [music, prefsRef]);

  // ---- 操作 ----
  const seek = useCallback(
    (i: number) => {
      const target = FORMATIONS[Math.max(0, Math.min(FORMATIONS.length - 1, i))]!;
      const index = FORMATIONS.indexOf(target);
      const showTime = target.start + 0.01;
      stateRef.current.formationIndex = index;
      stateRef.current.showTime = showTime;
      setFormationIndex(index);
      // ループの次の知らせを待たずに、帯と時刻を動かす（一時停止中や、舞台を描けない環境のため）
      hud.set({ ...hud.get(), time: showTime });
    },
    [hud]
  );
  const onPrev = useCallback(() => seek(stateRef.current.formationIndex - 1), [seek]);
  const onNext = useCallback(() => seek(stateRef.current.formationIndex + 1), [seek]);
  const togglePlay = useCallback(() => setPlaying((p) => !p), []);
  const setSpeed = useCallback((value: SpeedStep) => {
    speedChosen.current = true;
    dispatch({ type: 'speed', value });
  }, []);
  const changeSpeed = useCallback(
    (dir: 1 | -1) => {
      const value = SPEED_STEPS[SPEED_STEPS.indexOf(prefsRef.current.speed) + dir];
      if (value === undefined) return;
      setSpeed(value);
      showToast(`再生の速さ ${fmtSpeed(value)}`);
    },
    [prefsRef, setSpeed, showToast]
  );
  const { active: fullscreen, toggle: toggleFullscreen } = useFullscreen();
  const saveImage = useCallback(() => {
    const url = handleRef.current?.capture();
    if (!url) {
      showToast('画像を保存できませんでした');
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `astra-flock-${fileStamp(new Date())}.png`;
    a.click();
  }, [showToast]);

  const openSettings = useCallback((opener: HTMLElement | null) => {
    openerRef.current = opener;
    setSettingsOpen((open) => !open);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const openHelp = useCallback(() => setHelpOpen(true), []);
  const closeHelp = useCallback(() => setHelpOpen(false), []);
  const toggleAutoHide = useCallback(() => setAutoHide((v) => !v), [setAutoHide]);
  const onPaletteChange = useCallback(
    (value: PaletteKey) => dispatch({ type: 'palette', value }),
    []
  );
  const onSkyChange = useCallback((value: SkyKey) => dispatch({ type: 'sky', value }), []);
  const onSizeChange = useCallback((value: number) => dispatch({ type: 'droneSize', value }), []);
  const onVolumeChange = useCallback((value: number) => dispatch({ type: 'volume', value }), []);
  const onToggle = useCallback(
    (key: ToggleKey) => {
      if (key === 'music') {
        toggleMusic();
      } else if (key === 'lite') {
        // 軽量モードの切替は「自動」と「保存される設定」をまとめて扱う
        if (effectiveLiteRef.current) setAutoLite(false);
        dispatch({ type: 'set', key: 'lite', value: !effectiveLiteRef.current });
      } else {
        dispatch({ type: 'toggle', key });
      }
    },
    [toggleMusic, effectiveLiteRef]
  );

  const runShortcut = (command: ShortcutCommand) => {
    if (typeof command === 'object') {
      seek(command.act);
      return;
    }
    switch (command) {
      case 'play':
        return togglePlay();
      case 'prevAct':
        return onPrev();
      case 'nextAct':
        return onNext();
      case 'faster':
        return changeSpeed(1);
      case 'slower':
        return changeSpeed(-1);
      case 'view':
        return cycleCamera();
      case 'otherDrone':
        return other();
      case 'prevDrone':
        return step(-1);
      case 'nextDrone':
        return step(1);
      case 'music':
        toggleMusic();
        // 操作欄に音のボタンが見えていれば、その絵が変わるので十分。無いときだけ、何が起きたかを知らせる
        if (!layout.music || hudMode === 'off') {
          showToast(prefs.music ? '音楽を切りました' : '音楽を入れました');
        }
        return;
      case 'settings':
        return openSettings(null);
      case 'fullscreen':
        return toggleFullscreen();
      case 'saveImage':
        return saveImage();
      case 'hud':
        return toggleHud();
      case 'help':
        return openHelp();
      case 'escape':
        // 手前にある物から 1 つずつ戻す（操作の一覧は <dialog> が自分で閉じる）
        if (settingsOpen) closeSettings();
        else if (hudMode === 'off') revealHud();
    }
  };
  useShortcuts({
    actCount: FORMATIONS.length,
    isSoftFocus: visibility.isSoftFocus,
    run: runShortcut,
  });

  // ---- URL へ書き戻す（このページの URL を送れば同じ視点で開ける） ----
  useEffect(() => {
    const pov = prefs.camera === 'drone' && povIndex >= 0 ? povIndex : null;
    // 変わらないときは呼ばない（setSearchParams は同じ値でも履歴の置き換えと再描画を起こすため）
    const current = new URLSearchParams(window.location.search);
    const next = writeViewParams(current, { pov, pips: pips.slice(0, MAX_PIPS) });
    if (next.toString() !== current.toString()) setSearchParams(next, { replace: true });
  }, [prefs.camera, povIndex, pips, setSearchParams]);

  const act = FORMATIONS[formationIndex] ?? FORMATIONS[0]!;
  const actLabel = `演目 ${String(formationIndex + 1)}/${String(FORMATIONS.length)} ${act.jp}`;
  const style = {
    '--bar-h': `${String(layout.barHeight)}px`,
    '--side': `${String(layout.stageInset.right)}px`,
    '--settings-size': `${String(layout.settingsSize)}px`,
    '--fade': `${String(layout.fade)}px`,
  } as CSSProperties;

  return (
    // 夜景の舞台なので、明るいテーマを選んでいてもこの中は暗い側の色で固定する
    <div
      ref={rootRef}
      className="show-page"
      style={style}
      data-theme="dark"
      data-hud={hudMode}
      data-bar={layout.bar}
      data-strip={layout.droneStrip}
      data-settings={layout.settings}
      data-settings-open={settingsOpen ? '' : undefined}
    >
      <h1 className="show-vh">ドローンショーの観賞</h1>
      <p className="show-vh" role="status">
        {actLabel}
      </p>
      <div ref={probeRef} className="show-safe-area" aria-hidden="true" />

      <div id="stars-bg" aria-hidden="true" />
      <div
        id="canvas-root"
        ref={setCanvasRoot}
        role="img"
        aria-label={`舞台：${String(DRONE_COUNT)} 機のドローンが描く「${act.jp}」`}
      />
      {webglFailure && <WebglNotice failure={webglFailure} />}

      <ChromeTop />
      {prefs.camera === 'drone' && (
        <DroneStrip povIndex={povIndex} onStep={step} onOther={other} onBack={backToOrbit} />
      )}
      <PipViews views={shownPips} coords={pipCoords} onPromote={promotePip} onRemove={removePip} />
      <TransportBar
        kind={layout.bar}
        viewKind={layout.view}
        settingsText={layout.settingsText}
        actColumns={layout.actColumns}
        formations={FORMATIONS}
        currentIndex={formationIndex}
        totalTime={TOTAL_TIME}
        hud={hud}
        playing={playing}
        speed={prefs.speed}
        camera={prefs.camera}
        music={layout.music ? prefs.music : null}
        settingsOpen={settingsOpen}
        fullscreen={fullscreen}
        onPlayToggle={togglePlay}
        onPrev={onPrev}
        onNext={onNext}
        onSeek={seek}
        onCameraChange={changeCamera}
        onCameraCycle={cycleCamera}
        onMusic={toggleMusic}
        onSettings={openSettings}
        onFullscreen={toggleFullscreen}
      />
      <TweaksPanel
        open={settingsOpen}
        openerRef={openerRef}
        prefs={effectivePrefs}
        hud={hud}
        act={act}
        povIndex={povIndex}
        pips={pips}
        maxPips={maxPips}
        pipNotice={pipNotice}
        autoHide={autoHide}
        onClose={closeSettings}
        onCameraChange={changeCamera}
        onRide={ride}
        onOther={other}
        onAddPip={addPip}
        onRemovePip={removePip}
        onPromotePip={promotePip}
        onPaletteChange={onPaletteChange}
        onSkyChange={onSkyChange}
        onSizeChange={onSizeChange}
        onSpeedChange={setSpeed}
        onToggle={onToggle}
        onVolumeChange={onVolumeChange}
        onAutoHideToggle={toggleAutoHide}
        onSaveImage={saveImage}
        onHelp={openHelp}
        onHideHud={toggleHud}
      />
      <KeyboardHints open={helpOpen} onClose={closeHelp} />
    </div>
  );
}

/**
 * 短い知らせ（全ページ共通の ToastProvider）を、操作欄や設定に重ならない位置へ出す。
 * 知らせはこのページの外側に描かれるので、位置だけを <html> の変数で渡し、離れるときに消す。
 */
function useToastPlace({ edge, offset, right }: ToastPlace): void {
  useEffect(() => {
    const { style } = document.documentElement;
    const px = `${String(offset)}px`;
    style.setProperty('--show-toast-top', edge === 'top' ? px : 'auto');
    style.setProperty('--show-toast-bottom', edge === 'bottom' ? px : 'auto');
    style.setProperty('--show-toast-right', `${String(right)}px`);
    return () => {
      style.removeProperty('--show-toast-top');
      style.removeProperty('--show-toast-bottom');
      style.removeProperty('--show-toast-right');
    };
  }, [edge, offset, right]);
}
