import { useEffect, useState } from 'react';
import { isImeKey } from '~/hooks/ime';
import { LIMITS } from '../limits';
import { parseBpm } from '../format';

interface Props {
  value: number;
  onChange: (v: number) => void;
}

/**
 * 曲の速さ。打っている途中の文字はそのまま見せ、範囲に入った時点で拍の線に反映する。
 * 範囲の外のまま離れたら、近い値に直す（1 文字ごとに直すと「90」の 9 が 30 に化けて打てない）。
 */
export function BpmField({ value, onChange }: Props) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const settle = () => {
    const v = parseBpm(text) ?? value;
    setText(String(v));
    if (v !== value) onChange(v);
  };

  return (
    <label className="ch-bpm">
      <input
        type="text"
        inputMode="numeric"
        className="ui-input"
        maxLength={3}
        value={text}
        aria-label="拍の速さ（1 分あたりの拍）"
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          const v = parseBpm(next);
          const typed = Number.parseInt(next.normalize('NFKC'), 10);
          if (v !== null && v === typed && v !== value) onChange(v);
        }}
        onBlur={settle}
        onKeyDown={(e) => {
          if (isImeKey(e.nativeEvent)) return;
          const step = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
          if (step !== 0) {
            e.preventDefault();
            const v = parseBpm(String((parseBpm(text) ?? value) + step * (e.shiftKey ? 10 : 1)));
            if (v !== null) onChange(v);
          } else if (e.key === 'Enter') {
            settle();
          }
        }}
        title={`${String(LIMITS.bpm.min)}〜${String(LIMITS.bpm.max)}（↑↓で 1 ずつ）`}
      />
      <span aria-hidden="true">BPM</span>
    </label>
  );
}
