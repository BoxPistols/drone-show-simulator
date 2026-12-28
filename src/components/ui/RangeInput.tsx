import type { CSSProperties } from 'react';

interface Props {
  id: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** 読み上げに出す値（「38 秒」など） */
  text: string;
  /** 補足の文の id */
  describedBy?: string;
  onChange: (value: number) => void;
}

/**
 * 範囲から値を選ぶつまみ。見た目は styles/controls.css の .ui-range。
 * 名前は、id を指す label で付ける
 */
export function RangeInput({ id, min, max, step, value, text, describedBy, onChange }: Props) {
  // 溝のうち、色を付ける割合（0〜1）。選べる範囲が無いときは全部
  const filled = max > min ? (value - min) / (max - min) : 1;
  return (
    <input
      id={id}
      type="range"
      className="ui-range"
      min={min}
      max={max}
      step={step}
      value={value}
      aria-valuetext={text}
      aria-describedby={describedBy}
      style={{ '--filled': filled.toFixed(4) } as CSSProperties}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
