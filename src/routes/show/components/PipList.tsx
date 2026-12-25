import { memo } from 'react';
import { Icon } from '~/components/icons/Icon';
import { droneIdFromIndex } from '~/lib/droneId';

interface Props {
  /** 小窓で見ている機体（利用者が選んだ順） */
  pips: readonly number[];
  /** いま出せる数。軽量モードでは 0 */
  maxPips: number;
  /** 小窓が要求どおりに出ていない理由。無ければ null */
  notice: string | null;
  onRemove: (index: number) => void;
  onPromote: (index: number) => void;
}

/** 設定の「小窓」。いま小窓で見ている機体の一覧と、メインとの入れ替え・取り外し */
export const PipList = memo(function PipList({
  pips,
  maxPips,
  notice,
  onRemove,
  onPromote,
}: Props) {
  return (
    <>
      {notice && (
        <p className="set-notice" role="status">
          {notice}
        </p>
      )}
      {pips.length === 0 ? (
        <p className="set-hint">
          {maxPips > 0 ? (
            <>
              上の「小窓に追加」で、ほかの機体の目線を並べて見られます
              <span className="desktop-only">。Shift を押しながら機体をクリックしても足せます</span>
            </>
          ) : (
            '軽量モードを切ると、ほかの機体の目線を並べて見られます'
          )}
        </p>
      ) : (
        <ul className="set-pips" aria-label="小窓で見ている機体">
          {pips.map((i) => {
            const id = droneIdFromIndex(i);
            return (
              <li key={i}>
                <span className="drone-id">{id}</span>
                <button
                  type="button"
                  className="ui-btn"
                  onClick={() => onPromote(i)}
                  aria-label={`${id} をメインの視点にする`}
                >
                  メインにする
                </button>
                <button
                  type="button"
                  className="ui-icon-btn"
                  onClick={() => onRemove(i)}
                  aria-label={`${id} の小窓を閉じる`}
                  title="小窓を閉じる"
                >
                  <Icon name="close" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
});
