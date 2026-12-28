import { type CSSProperties, type ReactNode, useId } from 'react';
import { RangeInput } from '~/components/ui/RangeInput';

interface SwitchProps {
  label: string;
  /** 押すと何が変わるかを 1 行で */
  hint?: string;
  on: boolean;
  /** いまは効かないとき true。理由を hint に書く */
  disabled?: boolean;
  onToggle: () => void;
}

/** 入 / 切。行のどこを押しても切り替わる */
export function Switch({ label, hint, on, disabled, onToggle }: SwitchProps) {
  const id = useId();
  return (
    <button
      type="button"
      role="switch"
      className="set-switch"
      aria-checked={on}
      // disabled にするとキーで届かず、効かない理由を読めないので、aria-disabled にする
      aria-disabled={disabled}
      aria-labelledby={`${id}-label`}
      aria-describedby={hint ? `${id}-hint` : undefined}
      onClick={disabled ? undefined : onToggle}
    >
      <span className="set-switch-text">
        <span id={`${id}-label`}>{label}</span>
        {hint && (
          <span id={`${id}-hint`} className="set-hint">
            {hint}
          </span>
        )}
      </span>
      <span className="set-switch-track" />
    </button>
  );
}

interface SliderProps {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  /** 画面と読み上げに出す値 */
  text: string;
  onChange: (value: number) => void;
}

export function Slider({ label, min, max, step, value, text, onChange }: SliderProps) {
  const id = useId();
  return (
    <div className="set-slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{text}</output>
      <RangeInput
        id={id}
        min={min}
        max={max}
        step={step}
        value={value}
        text={text}
        onChange={onChange}
      />
    </div>
  );
}

export interface TileOption<T extends string> {
  value: T;
  label: string;
  /** 見本の色。1 色ずつ区切って並べる */
  bands?: readonly string[];
  /** 見本に使う背景（空の色など） */
  background?: string;
}

interface TilesProps<T extends string> {
  /** 見本の上に出す見出し */
  label: string;
  options: readonly TileOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

/** 色や空の見本から 1 つ選ぶ。見本だけでは区別できない人のために、名前を必ず出す */
export function Tiles<T extends string>({ label, options, value, onChange }: TilesProps<T>) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={`${id}-label`} className="set-tiles">
      <span id={`${id}-label`} className="set-label">
        {label}
      </span>
      {options.map((o) => (
        <label key={o.value} className="set-tile">
          <input
            type="radio"
            name={id}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
          />
          <span className="set-tile-sample" style={sampleStyle(o)} />
          <span className="set-tile-name">{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function sampleStyle({ bands, background }: TileOption<string>): CSSProperties {
  if (background) return { background };
  if (!bands || bands.length === 0) return {};
  const step = 100 / bands.length;
  const stops = bands.map(
    (c, i) => `${c} ${String(Math.round(i * step))}% ${String(Math.round((i + 1) * step))}%`
  );
  return { background: `linear-gradient(90deg, ${stops.join(', ')})` };
}

interface GroupProps {
  title: string;
  /** 見出しの右に出す短い値（「2 / 4」など） */
  aside?: ReactNode;
  children: ReactNode;
}

/** 設定のひとまとまり。見出しで飛べるように section と h3 を対にする */
export function SettingsGroup({ title, aside, children }: GroupProps) {
  const id = useId();
  return (
    <section className="set-group" aria-labelledby={id}>
      <div className="set-group-head">
        <h3 id={id}>{title}</h3>
        {aside !== undefined && <span className="set-aside">{aside}</span>}
      </div>
      {children}
    </section>
  );
}
