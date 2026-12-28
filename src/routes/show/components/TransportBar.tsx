import { Fragment, memo } from 'react';
import { Icon } from '~/components/icons/Icon';
import { useMenu } from '~/hooks/useMenu';
import type { ComputedFormation } from '~/types/formations';
import type { CameraMode, HudInfo, SpeedStep } from '../types';
import { fmtSpeed, fmtTime } from '../utils';
import { ActList } from './ActList';
import type { BarKind, ViewControlKind } from './hudLayout';
import { ProgrammeBar } from './ProgrammeBar';
import { ShowIcon } from './ShowIcon';
import { type Store, useStoreValue } from './store';
import { ViewControl } from './ViewControl';

interface Props {
  /** 1 段・2 段・帯なし */
  kind: BarKind;
  viewKind: ViewControlKind;
  /** 設定のボタンに文字を添えるか */
  settingsText: boolean;
  /** 演目の一覧を並べる列の数 */
  actColumns: number;
  formations: readonly ComputedFormation[];
  currentIndex: number;
  totalTime: number;
  hud: Store<HudInfo>;
  playing: boolean;
  speed: SpeedStep;
  camera: CameraMode;
  /** 音楽が鳴る設定か。置く幅が無い画面では null。ボタンを出さない（設定の側で切り替える） */
  music: boolean | null;
  settingsOpen: boolean;
  /** 全画面にできない環境（iPhone など）では null。ボタンを出さない */
  fullscreen: boolean | null;
  onPlayToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (i: number) => void;
  onCameraChange: (mode: CameraMode) => void;
  onCameraCycle: () => void;
  onMusic: () => void;
  onSettings: (opener: HTMLElement) => void;
  onFullscreen: () => void;
}

/** 経過時間。秒が変わったときだけ描き直す */
function Clock({ hud, total }: { hud: Store<HudInfo>; total: number }) {
  const sec = useStoreValue(hud, (h) => Math.floor(h.time));
  return (
    <span className="now-time">
      <span className="show-vh">経過時間 </span>
      {fmtTime(sec)}
      <span className="now-total"> / {fmtTime(total)}</span>
    </span>
  );
}

/**
 * 下の操作欄。再生・演目・視点・音・設定・全画面を 1 つにまとめる。
 * 並べ方（1 段か 2 段か）は hudLayout が画面の大きさから決める。読み上げと Tab の順は見た目の順と同じにする。
 */
export const TransportBar = memo(function TransportBar({
  kind,
  viewKind,
  settingsText,
  actColumns,
  formations,
  currentIndex,
  totalTime,
  hud,
  playing,
  speed,
  camera,
  music,
  settingsOpen,
  fullscreen,
  onPlayToggle,
  onPrev,
  onNext,
  onSeek,
  onCameraChange,
  onCameraCycle,
  onMusic,
  onSettings,
  onFullscreen,
}: Props) {
  const current = formations[currentIndex];
  const acts = useMenu({ columns: actColumns });

  const transport = (
    <div className="bar-transport">
      <button
        type="button"
        className="bar-btn"
        onClick={onPrev}
        aria-label="前の演目 (←)"
        title="前の演目（←）"
      >
        <ShowIcon name="skipPrev" />
      </button>
      <button
        type="button"
        className="bar-play"
        onClick={onPlayToggle}
        aria-label={playing ? '一時停止 (Space)' : '再生 (Space)'}
        // 名前が「一時停止」と「再生」で入れ替わるので、押された状態（aria-pressed）は付けない
        title={playing ? '一時停止（Space）' : '再生（Space）'}
      >
        <ShowIcon name={playing ? 'pause' : 'play'} size={26} />
      </button>
      <button
        type="button"
        className="bar-btn"
        onClick={onNext}
        aria-label="次の演目 (→)"
        title="次の演目（→）"
      >
        <ShowIcon name="skipNext" />
      </button>
    </div>
  );

  const programme = (
    <div className="bar-programme">
      <p className="now">
        <button {...acts.buttonProps} type="button" className="now-pick" title="演目を選ぶ">
          <span className="show-vh">演目を選ぶ：</span>
          <span className="now-name">{current?.jp}</span>
          <span className="now-count">
            {currentIndex + 1}/{formations.length}
          </span>
          <Icon name="up" size={16} />
        </button>
        {speed !== 1 && <span className="now-speed">速さ {fmtSpeed(speed)}</span>}
        <Clock hud={hud} total={totalTime} />
      </p>
      {kind !== 'mini' && (
        <ProgrammeBar
          formations={formations}
          currentIndex={currentIndex}
          hud={hud}
          onSeek={onSeek}
        />
      )}
    </div>
  );

  const others = (
    <div className="bar-others">
      <ViewControl
        kind={viewKind}
        value={camera}
        onChange={onCameraChange}
        onCycle={onCameraCycle}
      />
      {music !== null && (
        <button
          type="button"
          className={`bar-btn${music ? ' on' : ''}`}
          onClick={onMusic}
          aria-label="アンビエント音楽 (M)"
          aria-pressed={music}
          title={music ? '音楽を切る（M）' : '音楽を入れる（M）'}
        >
          <ShowIcon name={music ? 'soundOn' : 'soundOff'} />
        </button>
      )}
      <button
        type="button"
        className={`bar-btn${settingsText ? ' with-text' : ''}${settingsOpen ? ' on' : ''}`}
        onClick={(e) => onSettings(e.currentTarget)}
        aria-label="演出設定 (T)"
        aria-expanded={settingsOpen}
        aria-controls="tweaks-panel"
        title="演出設定（T）"
      >
        <ShowIcon name="settings" />
        {settingsText && <span>設定</span>}
      </button>
      {fullscreen !== null && (
        <button
          type="button"
          className="bar-btn"
          onClick={onFullscreen}
          aria-label={fullscreen ? '全画面をやめる (F)' : '全画面 (F)'}
          title={fullscreen ? '全画面をやめる（F）' : '全画面（F）'}
        >
          <ShowIcon name={fullscreen ? 'exitFullscreen' : 'fullscreen'} />
        </button>
      )}
    </div>
  );

  // 2 段のときは帯が上の段に来る。key を付けて、並べ替えてもボタンの状態やフォーカスが失われないようにする
  const parts =
    kind === 'stack'
      ? ([
          ['programme', programme],
          ['transport', transport],
          ['others', others],
        ] as const)
      : ([
          ['transport', transport],
          ['programme', programme],
          ['others', others],
        ] as const);

  return (
    <div
      id="show-controls"
      className="show-bar show-fade"
      role="toolbar"
      aria-label="再生コントロール"
      // 「操作欄へスキップ」の行き先
      tabIndex={-1}
    >
      {parts.map(([key, node]) => (
        <Fragment key={key}>{node}</Fragment>
      ))}
      {acts.open && (
        <ActList
          formations={formations}
          currentIndex={currentIndex}
          columns={actColumns}
          menu={acts}
          onSeek={onSeek}
        />
      )}
    </div>
  );
});
