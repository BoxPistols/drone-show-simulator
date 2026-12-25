import { memo, useId, useState } from 'react';
import { isImeKey } from '~/hooks/ime';
import { droneIdFromIndex, indexFromDroneId, stepDroneIndex } from '~/lib/droneId';
import { DRONE_COUNT } from '~/lib/formations';

interface Props {
  /** いま乗っている機体。未選択は -1 */
  povIndex: number;
  /** 小窓を足せない理由。足せるなら null */
  pipBlocked: string | null;
  onRide: (index: number) => void;
  onAddPip: (index: number) => void;
}

const LAST_ID = droneIdFromIndex(DRONE_COUNT - 1);
const ERROR_TEXT = `AS-001〜${LAST_ID} の ID か、1〜${String(DRONE_COUNT)} の番号を入力してください`;

/** 全角の英数字や記号（ＡＳ－０４２）も、半角と同じに読む */
function parseDrone(text: string): number | null {
  return indexFromDroneId(text.normalize('NFKC').replace(/[‐-―−ー]/g, '-'));
}

/**
 * 機体を ID で指定して乗る / 小窓に足す。3D 画面の点をクリックできない人（キーボード・読み上げ）の入口も兼ねる。
 * ↑↓ キーで ID を 1 つずつ送れる。
 */
export const DronePicker = memo(function DronePicker({
  povIndex,
  pipBlocked,
  onRide,
  onAddPip,
}: Props) {
  const id = useId();
  const inputId = `${id}-input`;
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const read = (): number | null => {
    const i = parseDrone(text);
    setError(i === null ? ERROR_TEXT : null);
    return i;
  };

  return (
    <form
      className="set-picker"
      onSubmit={(e) => {
        e.preventDefault();
        const i = read();
        if (i !== null) onRide(i);
      }}
      noValidate
    >
      <label htmlFor={inputId}>機体を指定</label>
      <input
        id={inputId}
        className="ui-input"
        type="text"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder={povIndex >= 0 ? droneIdFromIndex(povIndex) : 'AS-001'}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError(null);
        }}
        onKeyDown={(e) => {
          // 変換中の Enter は確定、↑↓ は候補選びなので、送信や ID 送りに使わない
          if (isImeKey(e.nativeEvent)) {
            if (e.key === 'Enter') e.preventDefault();
            return;
          }
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
          e.preventDefault();
          const from = parseDrone(text) ?? povIndex;
          setText(droneIdFromIndex(stepDroneIndex(from, e.key === 'ArrowUp' ? 1 : -1)));
          setError(null);
        }}
        aria-invalid={error !== null}
        aria-describedby={error ? `${errorId} ${helpId}` : helpId}
      />
      <p id={errorId} className="set-error" role="alert">
        {error}
      </p>
      <div className="set-actions">
        <button type="submit" className="ui-btn">
          この機体に乗る
        </button>
        <button
          type="button"
          className="ui-btn"
          disabled={pipBlocked !== null}
          aria-describedby={pipBlocked === null ? undefined : helpId}
          onClick={() => {
            const i = read();
            if (i !== null) {
              onAddPip(i);
              setText('');
            }
          }}
        >
          小窓に追加
        </button>
      </div>
      <p id={helpId} className="set-hint">
        {pipBlocked ?? (
          <>
            番号だけでも指定できます<span className="desktop-only">。↑↓ で 1 機ずつ</span>
          </>
        )}
      </p>
    </form>
  );
});
