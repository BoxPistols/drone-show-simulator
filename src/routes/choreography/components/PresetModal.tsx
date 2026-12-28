import { useRef, useState } from 'react';
import { Icon } from '~/components/icons/Icon';
import { Modal } from '~/components/ui/Modal';
import { isImeKey } from '~/hooks/ime';
import type { Preset } from '../programme';

interface Props {
  open: boolean;
  presets: Readonly<Record<string, Preset>>;
  onClose: () => void;
  onSave: (name: string) => void;
  onLoad: (name: string) => void;
  onDelete: (name: string) => void;
}

/** 名前の長さの上限（文字） */
const MAX_NAME = 40;

function savedOn(at: number): string {
  if (at <= 0) return '';
  return new Date(at).toLocaleString('ja-JP', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** 名前を付けて、いくつもの振付をこのブラウザに残す */
export function PresetModal({ open, ...rest }: Props) {
  // 開くたびに中身を作り直して、前に打ちかけた名前や削除の確認を残さない
  return (
    <Modal open={open} onClose={rest.onClose} label="プリセット" closeOnBackdrop={false}>
      <PresetBody {...rest} />
    </Modal>
  );
}

function PresetBody({ presets, onClose, onSave, onLoad, onDelete }: Omit<Props, 'open'>) {
  const [name, setName] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  /** 削除を確かめている行。もう一度押すと消す */
  const [asking, setAsking] = useState<string | null>(null);
  const sorted = Object.entries(presets).sort((a, b) => b[1].savedAt - a[1].savedAt);
  const trimmed = name.trim();
  const exists = trimmed !== '' && Object.hasOwn(presets, trimmed);

  const save = () => {
    if (!trimmed) return;
    onSave(trimmed);
    setName('');
  };

  // 入力欄を文書の先頭に置く。開いたときに最初の部品としてフォーカスが当たる（見た目の順は CSS で決める）
  return (
    <div className="pm">
      <div className="pm-save">
        <label htmlFor="pm-name">いまの振付に名前を付けて保存</label>
        <input
          ref={inputRef}
          id="pm-name"
          type="text"
          className="ui-input"
          maxLength={MAX_NAME}
          value={name}
          placeholder="例：秋の公演"
          aria-describedby="pm-hint"
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            // Enter だけでは保存しない。変換の確定と区別できず、途中の名前で保存してしまう
            if (e.key !== 'Enter' || isImeKey(e.nativeEvent)) return;
            if (!e.metaKey && !e.ctrlKey) return;
            e.preventDefault();
            save();
          }}
        />
        <button type="button" className="ui-btn primary" onClick={save} disabled={!trimmed}>
          {exists ? '上書き保存' : '保存'}
        </button>
        <p id="pm-hint" className="pm-hint">
          {exists
            ? '同じ名前のプリセットを置き換えます'
            : 'Ctrl（⌘）+ Enter でも保存できます。保存先はこのブラウザです'}
        </p>
      </div>
      {sorted.length === 0 ? (
        <p className="pm-empty">保存したプリセットはまだありません</p>
      ) : (
        <ul className="pm-list">
          {sorted.map(([key, p]) => (
            <li key={key}>
              <div className="pm-info">
                <div className="pm-name">{key}</div>
                <div className="pm-meta">
                  {p.formations.length} 演目 {savedOn(p.savedAt)}
                </div>
              </div>
              <button type="button" className="ui-btn" onClick={() => onLoad(key)}>
                読み込む
              </button>
              {/* 1 回目で「削除する」に変わり、2 回目で消す。同じボタンのままなのでフォーカスは動かない */}
              <button
                type="button"
                className={asking === key ? 'ui-btn danger' : 'ui-icon-btn'}
                aria-label={asking === key ? `${key} を本当に削除` : `${key} を削除`}
                title={asking === key ? undefined : '削除'}
                onBlur={() => setAsking(null)}
                onClick={(e) => {
                  if (asking !== key) {
                    setAsking(key);
                  } else if (e.detail < 2) {
                    // ダブルクリックの 2 回目では消さない
                    onDelete(key);
                    inputRef.current?.focus();
                  }
                }}
              >
                {asking === key ? '削除する' : <Icon name="trash" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="pm-head">
        <h2>プリセット</h2>
        <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="閉じる">
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
