import { memo, type MutableRefObject, useEffect, useId, useMemo, useRef } from 'react';
import { Icon } from '~/components/icons/Icon';
import { PALETTES, SKIES } from '~/lib/formations';
import type { ComputedFormation, PaletteKey, SkyKey } from '~/types/formations';
import { PALETTE_KEYS, SKY_KEYS } from '~/types/formations';
import {
  type CameraMode,
  type HudInfo,
  type ShowPrefs,
  SPEED_STEPS,
  type SpeedStep,
  type ToggleKey,
} from '../types';
import { fmtSpeed } from '../utils';
import { SettingsGroup, Slider, Switch, type TileOption, Tiles } from './controls';
import { DronePicker } from './DronePicker';
import { formationHeight } from './formationHeight';
import { PipList } from './PipList';
import { ShowIcon } from './ShowIcon';
import { skySample } from './skySample';
import { type Store, useStoreValue } from './store';
import { ViewRadios } from './ViewControl';
import { VIEWS } from './views';

interface Props {
  open: boolean;
  /** 設定を開くのに押したボタン。キーで開いたときは null。閉じたらここへフォーカスを返す */
  openerRef: MutableRefObject<HTMLElement | null>;
  prefs: ShowPrefs;
  hud: Store<HudInfo>;
  /** いまの演目 */
  act: ComputedFormation;
  /** 機体目線で乗っている機体（0 始まり）。未選択は -1 */
  povIndex: number;
  /** 小窓で見ている機体（利用者が選んだ順） */
  pips: readonly number[];
  maxPips: number;
  pipNotice: string | null;
  /** 操作が無いとき、操作欄を自動で隠すか */
  autoHide: boolean;
  onClose: () => void;
  onCameraChange: (mode: CameraMode) => void;
  onRide: (index: number) => void;
  onOther: () => void;
  onAddPip: (index: number) => void;
  onRemovePip: (index: number) => void;
  onPromotePip: (index: number) => void;
  onPaletteChange: (k: PaletteKey) => void;
  onSkyChange: (k: SkyKey) => void;
  onSizeChange: (n: number) => void;
  onSpeedChange: (s: SpeedStep) => void;
  onToggle: (key: ToggleKey) => void;
  onVolumeChange: (v: number) => void;
  onAutoHideToggle: () => void;
  onSaveImage: () => void;
  onHelp: () => void;
  onHideHud: () => void;
}

const PALETTE_OPTIONS: readonly TileOption<PaletteKey>[] = PALETTE_KEYS.map((value) => ({
  value,
  label: PALETTES[value].jp,
  bands: PALETTES[value].colors,
}));

const SKY_OPTIONS: readonly TileOption<SkyKey>[] = SKY_KEYS.map((value) => ({
  value,
  label: SKIES[value].jp,
  background: skySample(value),
}));

/** 舞台のいまの状態。設定を開いている間だけ購読する */
function StageStatus({ hud, act }: { hud: Store<HudInfo>; act: ComputedFormation }) {
  const fps = useStoreValue(hud, (h) => h.fps);
  const dpr = useStoreValue(hud, (h) => h.dpr);
  const { low, high } = useMemo(() => formationHeight(act.targets), [act]);
  return (
    <dl className="ui-rows">
      <div>
        <dt>「{act.jp}」の高さ</dt>
        <dd>
          {Math.round(low)}〜{Math.round(high)} m
        </dd>
      </div>
      <div>
        <dt>描画の速さ</dt>
        <dd>{fps > 0 ? `毎秒 ${String(fps)} 回` : '止まっています'}</dd>
      </div>
      <div>
        <dt>解像度</dt>
        <dd>{dpr.toFixed(2)} 倍</dd>
      </div>
    </dl>
  );
}

/**
 * 演出設定。広い画面では右の列、携帯では下からのシート（置き方は show.css が data-settings で決める）。
 * props が変わらない限り再描画しない（HUD の更新ごとに描き直さないため memo）。
 * 閉じているときも DOM は残す（開閉のたびに作り直さない／E2E が #tweaks-panel を参照する）。
 */
export const TweaksPanel = memo(function TweaksPanel({
  open,
  openerRef,
  prefs,
  hud,
  act,
  povIndex,
  pips,
  maxPips,
  pipNotice,
  autoHide,
  onClose,
  onCameraChange,
  onRide,
  onOther,
  onAddPip,
  onRemovePip,
  onPromotePip,
  onPaletteChange,
  onSkyChange,
  onSizeChange,
  onSpeedChange,
  onToggle,
  onVolumeChange,
  onAutoHideToggle,
  onSaveImage,
  onHelp,
  onHideHud,
}: Props) {
  const titleId = useId();
  const speedId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  // 開いたら見出しへ、閉じたら開く前にいた場所へフォーカスを移す
  useEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    const back = openerRef.current ?? document.activeElement;
    titleRef.current?.focus({ preventScroll: true });
    return () => {
      const active = document.activeElement;
      // 閉じる前に利用者が別の場所へ移っていたら、連れ戻さない
      if (active && active !== document.body && !panel.contains(active)) return;
      if (back instanceof HTMLElement && back !== document.body && back.isConnected) {
        back.focus({ preventScroll: true });
      } else if (active instanceof HTMLElement) {
        active.blur();
      }
    };
  }, [open, openerRef]);

  return (
    <div
      ref={panelRef}
      id="tweaks-panel"
      className={open ? 'set-panel open' : 'set-panel'}
      role="dialog"
      aria-labelledby={titleId}
      aria-hidden={!open}
    >
      <div className="set-head">
        <h2 id={titleId} ref={titleRef} tabIndex={-1}>
          演出設定
        </h2>
        <button
          type="button"
          className="ui-icon-btn"
          aria-label="設定を閉じる"
          title="閉じる（Esc）"
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </div>

      <div className="set-body">
        <SettingsGroup title="視点">
          <ViewRadios value={prefs.camera} onChange={onCameraChange} className="set-seg" />
          <p className="set-hint">{VIEWS[prefs.camera].hint}</p>
          {prefs.camera === 'drone' && (
            <button type="button" className="ui-btn" onClick={onOther}>
              別の機体へ
            </button>
          )}
          <DronePicker
            povIndex={povIndex}
            pipBlocked={
              maxPips === 0
                ? '軽量モードでは、小窓を追加できません'
                : pips.length >= maxPips
                  ? `小窓は ${String(maxPips)} つまでです`
                  : null
            }
            onRide={onRide}
            onAddPip={onAddPip}
          />
        </SettingsGroup>

        <SettingsGroup title="光と空">
          <Switch
            label="線の表示"
            hint="同じ舞台を、白黒の線と点だけで描きます。編隊を囲む枠と、海面からの高さも出ます。光の色・空・残像の設定は、戻すまで効きません"
            on={prefs.wire}
            onToggle={() => onToggle('wire')}
          />
          <Tiles
            label="光の色"
            options={PALETTE_OPTIONS}
            value={prefs.palette}
            onChange={onPaletteChange}
          />
          <Tiles label="空" options={SKY_OPTIONS} value={prefs.sky} onChange={onSkyChange} />
          <Switch label="光のにじみ" on={prefs.glow} onToggle={() => onToggle('glow')} />
          <Slider
            label="光の大きさ"
            min={0.5}
            max={2.5}
            step={0.1}
            value={prefs.droneSize}
            text={`${prefs.droneSize.toFixed(1)} 倍`}
            onChange={onSizeChange}
          />
        </SettingsGroup>

        <SettingsGroup title="動き">
          <div role="radiogroup" aria-labelledby={`${speedId}-label`}>
            <span id={`${speedId}-label`} className="set-label">
              再生の速さ
            </span>
            <div className="ui-seg set-seg">
              {SPEED_STEPS.map((s) => (
                <label key={s}>
                  <input
                    type="radio"
                    name={speedId}
                    value={s}
                    checked={prefs.speed === s}
                    onChange={() => onSpeedChange(s)}
                  />
                  {fmtSpeed(s)}
                </label>
              ))}
            </div>
          </div>
          <Switch
            label="視点をゆっくり動かす"
            hint="観客席から見る向きが、左右へ 25 度ずつ行き来します"
            on={prefs.rotate}
            onToggle={() => onToggle('rotate')}
          />
          <Switch
            label="光の残像"
            hint={
              prefs.lite
                ? '軽量モードでは出ません'
                : prefs.wire
                  ? '線の表示では出ません'
                  : undefined
            }
            on={prefs.trails}
            disabled={prefs.lite || prefs.wire}
            onToggle={() => onToggle('trails')}
          />
        </SettingsGroup>

        <SettingsGroup title="音">
          <Switch
            label="アンビエント音楽"
            hint="演目に合わせて和音が変わる環境音"
            on={prefs.music}
            onToggle={() => onToggle('music')}
          />
          <Slider
            label="音量"
            min={0}
            max={1}
            step={0.05}
            value={prefs.volume}
            text={`${String(Math.round(prefs.volume * 100))}%`}
            onChange={onVolumeChange}
          />
        </SettingsGroup>

        <SettingsGroup
          title="小窓"
          aside={maxPips > 0 ? `${String(pips.length)} / ${String(maxPips)}` : undefined}
        >
          <PipList
            pips={pips}
            maxPips={maxPips}
            notice={pipNotice}
            onRemove={onRemovePip}
            onPromote={onPromotePip}
          />
        </SettingsGroup>

        <SettingsGroup title="表示の状態">
          <Switch
            label="軽量モード"
            hint="解像度を抑え、海と光の表現を簡単にします。小窓と光の残像は使えません"
            on={prefs.lite}
            onToggle={() => onToggle('lite')}
          />
          <Switch
            label="操作欄を自動で隠す"
            hint="再生中に 4 秒触らないと消えます"
            on={autoHide}
            onToggle={onAutoHideToggle}
          />
          {open && <StageStatus hud={hud} act={act} />}
          <div className="set-actions">
            <button type="button" className="ui-btn" onClick={onSaveImage}>
              <ShowIcon name="camera" size={20} />
              画像を保存
            </button>
            <button type="button" className="ui-btn" onClick={onHideHud}>
              <ShowIcon name="hide" size={20} />
              操作欄を隠す
            </button>
            <button type="button" className="ui-btn" onClick={onHelp}>
              <ShowIcon name="keyboard" size={20} />
              操作の一覧
            </button>
          </div>
        </SettingsGroup>
      </div>
    </div>
  );
});
