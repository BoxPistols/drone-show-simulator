import { memo, useId } from 'react';
import { Icon } from '~/components/icons/Icon';
import { CAMERA_MODES, type CameraMode } from '../types';
import type { ViewControlKind } from './hudLayout';
import { ShowIcon } from './ShowIcon';
import { VIEWS } from './views';

function ViewIcon({ mode, size }: { mode: CameraMode; size?: number }) {
  const { icon } = VIEWS[mode];
  return icon === 'drone' ? (
    <Icon name="drone" size={size} />
  ) : (
    <ShowIcon name={icon} size={size} />
  );
}

interface RadiosProps {
  value: CameraMode;
  onChange: (mode: CameraMode) => void;
  className?: string;
}

/** 視点を 3 つから選ぶ。矢印キーと Space はブラウザ標準のラジオボタンの動きに任せる */
export const ViewRadios = memo(function ViewRadios({ value, onChange, className }: RadiosProps) {
  const name = useId();
  return (
    <div
      className={className ? `ui-seg ${className}` : 'ui-seg'}
      role="radiogroup"
      aria-label="視点"
    >
      {CAMERA_MODES.map((mode) => (
        <label key={mode}>
          <input
            type="radio"
            name={name}
            value={mode}
            checked={value === mode}
            onChange={() => onChange(mode)}
          />
          {VIEWS[mode].label}
        </label>
      ))}
    </div>
  );
});

interface Props {
  kind: ViewControlKind;
  value: CameraMode;
  onChange: (mode: CameraMode) => void;
  onCycle: () => void;
}

/** 操作欄の視点。広ければ 3 つ並べ、狭ければ押すたびに次の視点へ進むボタン 1 つにする */
export const ViewControl = memo(function ViewControl({ kind, value, onChange, onCycle }: Props) {
  if (kind === 'segment') return <ViewRadios value={value} onChange={onChange} />;
  const { label } = VIEWS[value];
  return (
    <button
      type="button"
      className={'bar-btn' + (kind === 'cycle' ? ' with-text' : '')}
      onClick={onCycle}
      aria-label={`視点を切り替える（いまは${label}） (C)`}
      title={`視点：${label}（C）`}
    >
      <ViewIcon mode={value} />
      {kind === 'cycle' && <span>{label}</span>}
    </button>
  );
});
