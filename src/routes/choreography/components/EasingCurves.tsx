import type { KeyboardEvent } from 'react';
import { EASING_FN } from '~/lib/easing';
import { EASING_NAMES, type EasingName } from '~/types/formations';
import { easingPath, EASING_LABEL } from '../curves';

interface Props {
  selected: EasingName;
  onChange: (e: EasingName) => void;
}

/** 次の形へ移る動き方を、曲線の絵と名前で選ぶ。横が時間、縦が進んだ割合 */
export function EasingCurves({ selected, onChange }: Props) {
  // ラジオボタンの決まりどおり、矢印キーで選び替え、Tab では 1 つの部品として通り過ぎる
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const n = EASING_NAMES.length;
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? n - 1
          : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (i + step) % n;
    onChange(EASING_NAMES[next]!);
    e.currentTarget.parentElement?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div className="ch-choices five" role="radiogroup" aria-label="補間曲線">
      {EASING_NAMES.map((name, i) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={selected === name}
          tabIndex={selected === name ? 0 : -1}
          onClick={() => onChange(name)}
          onKeyDown={(e) => onKeyDown(e, i)}
        >
          <svg className="ch-curve" viewBox="0 0 44 28" aria-hidden="true" focusable="false">
            <path d="M4 24h36" strokeWidth="1" opacity="0.45" />
            <path d={easingPath(EASING_FN[name], 4, 24, 36, 16)} strokeWidth="2" />
          </svg>
          <span>{EASING_LABEL[name]}</span>
        </button>
      ))}
    </div>
  );
}
