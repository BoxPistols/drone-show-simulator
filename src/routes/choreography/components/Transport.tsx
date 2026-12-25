import { useRef } from 'react';
import { Icon } from '~/components/icons/Icon';
import { fmtClock } from '../format';
import type { AudioMeta } from '../hooks/useAudio';
import { BpmField } from './BpmField';
import { Glyph } from './Glyph';

interface Props {
  playing: boolean;
  time: number;
  totalDur: number;
  /** 先頭に戻して再生する */
  onPlayAll: () => void;
  onToggle: () => void;
  onPrev: () => void;
  onNext: () => void;
  bpm: number;
  onBpm: (v: number) => void;
  audio: AudioMeta | null;
  onAudioFile: (file: File) => void;
  onAudioClear: () => void;
  zoomIn: (() => void) | null;
  zoomOut: (() => void) | null;
}

/** タイムラインの操作欄：再生・時刻・拍・音源・時間の拡大 */
export function Transport({
  playing,
  time,
  totalDur,
  onPlayAll,
  onToggle,
  onPrev,
  onNext,
  bpm,
  onBpm,
  audio,
  onAudioFile,
  onAudioClear,
  zoomIn,
  zoomOut,
}: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="ch-transport">
      <div className="tr-play">
        <button
          type="button"
          className="ui-icon-btn"
          onClick={onPlayAll}
          aria-label="先頭から通して再生"
          title="先頭から通して再生"
        >
          <Glyph name="restart" />
        </button>
        <button
          type="button"
          className="ui-icon-btn"
          onClick={onPrev}
          aria-label="前の演目"
          title="前の演目"
        >
          <Glyph name="back" />
        </button>
        <button
          type="button"
          className="ui-icon-btn tr-toggle"
          onClick={onToggle}
          aria-label={playing ? '一時停止' : '再生'}
          title={`${playing ? '一時停止' : '再生'}（スペース）`}
        >
          <Glyph name={playing ? 'pause' : 'play'} />
        </button>
        <button
          type="button"
          className="ui-icon-btn"
          onClick={onNext}
          aria-label="次の演目"
          title="次の演目"
        >
          <Glyph name="forward" />
        </button>
      </div>
      <div className="tr-time">
        <b>{fmtClock(time)}</b>
        <span className="tr-total"> / {fmtClock(totalDur)}</span>
      </div>

      <div className="tr-music">
        <BpmField value={bpm} onChange={onBpm} />
        <button
          type="button"
          className="ui-btn tr-audio"
          onClick={() => fileRef.current?.click()}
          title={audio ? `${audio.name}（押すと差し替え）` : '曲を読み込んで、振付と一緒に鳴らす'}
        >
          <Glyph name="music" size={18} />
          <span className="tr-song">{audio ? audio.name : '音源を読み込む'}</span>
          {audio && <span className="tr-length">・{fmtClock(audio.duration)}</span>}
        </button>
        {audio && (
          <button
            type="button"
            className="ui-icon-btn"
            onClick={onAudioClear}
            aria-label="音源を外す"
            title="音源を外す"
          >
            <Icon name="close" size={18} />
          </button>
        )}
        <input
          type="file"
          accept="audio/*"
          ref={fileRef}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            // 同じファイルを選び直しても change が届くように空へ戻す
            e.target.value = '';
            if (file) onAudioFile(file);
          }}
        />
      </div>

      <div className="tr-zoom" role="group" aria-label="タイムラインの拡大">
        <button
          type="button"
          className="ui-icon-btn"
          aria-disabled={!zoomOut}
          onClick={() => zoomOut?.()}
          aria-label="縮小"
          title="縮小"
        >
          <Glyph name="minus" />
        </button>
        <button
          type="button"
          className="ui-icon-btn"
          aria-disabled={!zoomIn}
          onClick={() => zoomIn?.()}
          aria-label="拡大"
          title="拡大"
        >
          <Icon name="plus" />
        </button>
      </div>
    </div>
  );
}
