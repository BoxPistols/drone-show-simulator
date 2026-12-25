import { memo } from 'react';
import { Icon } from '~/components/icons/Icon';
import { droneIdFromIndex } from '~/lib/droneId';

interface Props {
  povIndex: number;
  onStep: (dir: 1 | -1) => void;
  onOther: () => void;
  onBack: () => void;
}

/** 機体目線のときだけ出す。どの機体に乗っているかと、乗り換え・観客席への戻り */
export const DroneStrip = memo(function DroneStrip({ povIndex, onStep, onOther, onBack }: Props) {
  return (
    <div className="view-pill show-fade" role="group" aria-label="乗っている機体">
      <p role="status" aria-live="polite">
        <span className="vp-mode">機体目線</span>{' '}
        {povIndex >= 0 && <span className="vp-id drone-id">{droneIdFromIndex(povIndex)}</span>}
      </p>
      <button
        type="button"
        className="bar-btn"
        onClick={() => onStep(-1)}
        aria-label="ID が 1 つ前の機体へ ([)"
        title="1 つ前の機体（[）"
      >
        <Icon name="prev" />
      </button>
      <button
        type="button"
        className="bar-btn"
        onClick={() => onStep(1)}
        aria-label="ID が 1 つ次の機体へ (])"
        title="1 つ次の機体（]）"
      >
        <Icon name="next" />
      </button>
      <button
        type="button"
        className="bar-btn with-text"
        onClick={onOther}
        aria-label="別の機体の目線へ (V)"
        title="別の機体の目線へ（V）"
      >
        別の機体
      </button>
      <button
        type="button"
        className="bar-btn"
        onClick={onBack}
        aria-label="観客の視点に戻る"
        title="観客の視点に戻る"
      >
        <Icon name="close" />
      </button>
    </div>
  );
});
