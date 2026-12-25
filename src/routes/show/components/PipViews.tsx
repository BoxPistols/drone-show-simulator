import { memo } from 'react';
import { Icon } from '~/components/icons/Icon';
import { droneIdFromIndex } from '~/lib/droneId';
import type { DroneCoord, PipView } from '../types';
import { type Store, useStoreValue } from './store';

interface Props {
  /** 実際に描いている小窓（上限・配置・負荷の判定後） */
  views: readonly PipView[];
  coords: Store<readonly DroneCoord[]>;
  onPromote: (index: number) => void;
  onRemove: (index: number) => void;
}

/** 目で見る人には高さだけ、読み上げには 3 方向の位置も出す（canvas の中身は読み上げられないため） */
function Position({ coords, index }: { coords: Store<readonly DroneCoord[]>; index: number }) {
  const height = useStoreValue(coords, (list) => {
    const c = list.find((d) => d.index === index);
    return c ? Math.round(c.y) : null;
  });
  const text = useStoreValue(coords, (list) => {
    const c = list.find((d) => d.index === index);
    return c ? `x ${c.x.toFixed(1)} y ${c.y.toFixed(1)} z ${c.z.toFixed(1)} m` : '位置を取得中';
  });
  return (
    <>
      {height !== null && (
        <span className="pip-height show-fade" aria-hidden="true">
          高さ {height} m
        </span>
      )}
      <span className="show-vh" id={`pip-desc-${String(index)}`}>
        {text}
      </span>
    </>
  );
}

/**
 * 小窓の枠と操作。映像そのものは useDroneShow が同じ canvas の同じ位置に描くので、ここは透明な枠と文字だけ。
 * 位置は約 5 回/秒の更新なので、読み上げのうるささを避けて aria-live にはしない。
 */
export const PipViews = memo(function PipViews({ views, coords, onPromote, onRemove }: Props) {
  if (views.length === 0) return null;
  return (
    <section className="pip-layer" aria-label="小窓（他の機体の目線）">
      {views.map((v, k) => {
        const id = droneIdFromIndex(v.index);
        return (
          <div
            key={v.index}
            className="pip-frame"
            style={{ left: v.rect.x, top: v.rect.y, width: v.rect.w, height: v.rect.h }}
          >
            <button
              type="button"
              className="pip-main"
              onClick={() => onPromote(v.index)}
              aria-label={`小窓 ${String(k + 1)}: ${id} の目線。押すとメインの視点にする`}
              aria-describedby={`pip-desc-${String(v.index)}`}
              title="押すとメインの視点にします"
            >
              <span className="pip-id drone-id">{id}</span>
              <Position coords={coords} index={v.index} />
            </button>
            <button
              type="button"
              className="pip-close show-fade"
              onClick={() => onRemove(v.index)}
              aria-label={`${id} の小窓を閉じる`}
              title="小窓を閉じる"
            >
              <Icon name="close" size={18} />
            </button>
          </div>
        );
      })}
    </section>
  );
});
