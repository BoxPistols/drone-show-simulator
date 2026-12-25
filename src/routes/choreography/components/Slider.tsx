import { useId } from 'react';
import type { CSSProperties } from 'react';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  /** 画面と読み上げに出す値（「38 秒」など） */
  text: string;
  /** 名前と値の間に添える短い補足と、その詳しい説明 */
  note?: string | null;
  noteTitle?: string;
  onChange: (v: number) => void;
}

/** 名前・値・つまみを 1 組にした欄 */
export function Slider({ label, value, min, max, step, text, note, noteTitle, onChange }: Props) {
  const id = useId();
  const filled = max > min ? (value - min) / (max - min) : 1;
  return (
    <div className="ch-field">
      <label htmlFor={id}>{label}</label>
      {note && (
        <span className="ch-note" title={noteTitle}>
          {note}
        </span>
      )}
      <span className="ch-value">{text}</span>
      <input
        id={id}
        type="range"
        className="ch-range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={text}
        style={{ '--filled': filled.toFixed(4) } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
