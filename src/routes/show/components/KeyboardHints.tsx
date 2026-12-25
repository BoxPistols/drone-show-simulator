import { memo, useEffect, useId, useRef } from 'react';
import { Icon } from '~/components/icons/Icon';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** 操作・何が起きるか・キーボードとマウスのある端末だけの操作か */
type Row = readonly [key: string, desc: string, desktop?: boolean];

const STAGE: readonly Row[] = [
  ['ドラッグ', '見る向きを変える'],
  ['ホイール・2 本の指', '近づく / 離れる'],
  ['機体を押す', 'その機体に乗る'],
  ['Shift ＋ クリック', 'その機体を小窓に足す', true],
  ['空いた所を 2 回押す', '演目の正面へ戻る'],
];

const KEYS: readonly Row[] = [
  ['Space', '再生 / 一時停止'],
  ['← →', '前 / 次の演目'],
  ['1 〜 9', 'その番号の演目へ'],
  ['+ −', '再生の速さ'],
  ['C', '視点を切り替える'],
  ['V', '別の機体に乗る'],
  ['[ ]', '前 / 次の番号の機体へ'],
  ['Shift ＋ 矢印', '見る向きを変える'],
  ['PageUp・PageDown', '近づく / 離れる'],
  ['Home', '演目の正面へ戻る'],
  ['H', '操作欄を隠す / 出す'],
  ['T', '演出設定'],
  ['F', '全画面'],
  ['M', '音楽'],
  ['S', '画像を保存'],
  ['?', 'この一覧'],
];

function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <dl className="help-rows">
      {rows.map(([key, desc, desktop]) => (
        <div key={key} className={desktop ? 'desktop-only' : undefined}>
          <dt>{key}</dt>
          <dd>{desc}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * 操作の一覧。ネイティブの <dialog> で最前面に出し、フォーカスの閉じ込め・Esc・戻し先はブラウザに任せる。
 */
export const KeyboardHints = memo(function KeyboardHints({ open, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      // happy-dom など showModal が無い環境では open 属性で代用する
      if (typeof el.showModal === 'function') el.showModal();
      else el.setAttribute('open', '');
      el.scrollTop = 0;
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  // 幕の部分を押したら閉じる（中身は子要素なので、dialog 自身が押されたときは幕）
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onClick = (e: MouseEvent) => {
      if (e.target === el) onClose();
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
  }, [onClose]);

  return (
    <dialog
      ref={ref}
      className="help"
      aria-labelledby={titleId}
      onClose={onClose}
      // 読んでいる間に、後ろの舞台のショートカット（Space で再生など）が効かないようにする
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === '?' || e.key === '/') {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div className="help-body">
        <div className="set-head">
          <h2 id={titleId}>操作の一覧</h2>
          <button
            type="button"
            className="ui-icon-btn"
            aria-label="閉じる"
            title="閉じる（Esc）"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <h3>舞台</h3>
        <Rows rows={STAGE} />
        <section className="desktop-only">
          <h3>キーボード</h3>
          <Rows rows={KEYS} />
        </section>
      </div>
    </dialog>
  );
});
