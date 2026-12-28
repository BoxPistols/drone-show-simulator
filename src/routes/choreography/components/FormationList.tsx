import { memo, useEffect, useMemo, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import { VisuallyHidden } from '~/components/ui/VisuallyHidden';
import { FORMATIONS } from '~/lib/formations';
import type { EditableFormation, FormationId } from '~/types/formations';
import { fmtClock } from '../format';
import { Glyph } from './Glyph';
import { Menu } from './Menu';
import { ShapeThumb } from './ShapeThumb';

interface Props {
  formations: readonly EditableFormation[];
  selectedIndex: number;
  /** プレビューにいま映っている演目 */
  nowIndex: number;
  /** 増えるたびに、選んでいる行へフォーカスを移す（追加した直後など） */
  focusTick: number;
  onSelect: (i: number) => void;
  onMove: (dir: -1 | 1) => void;
  onAdd: (typeId: FormationId) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/** 演目の並び。並べ替え・複製・削除は上の道具欄にまとめ、選んでいる行に効かせる */
export const FormationList = memo(function FormationList({
  formations,
  selectedIndex,
  nowIndex,
  focusTick,
  onSelect,
  onMove,
  onAdd,
  onDuplicate,
  onDelete,
}: Props) {
  const rowsRef = useRef<HTMLOListElement>(null);
  const focusRow = (i: number) =>
    rowsRef.current?.querySelectorAll<HTMLElement>('.form-item')[i]?.focus();

  const selectedRef = useRef(selectedIndex);
  useEffect(() => {
    selectedRef.current = selectedIndex;
  }, [selectedIndex]);
  useEffect(() => {
    if (focusTick > 0) focusRow(selectedRef.current);
  }, [focusTick]);

  // 選んだ行が一覧の外に隠れていたら、見える所まで送る。動かすのは一覧だけ（携帯でページごと動くのを防ぐ）
  useEffect(() => {
    const box = rowsRef.current;
    const row = box?.querySelectorAll<HTMLElement>('.form-item')[selectedIndex];
    if (!box || !row) return;
    const b = box.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.top < b.top) box.scrollTop -= b.top - r.top;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }, [selectedIndex]);

  const onRowKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const last = formations.length - 1;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? -1 : 1;
      if (i + dir < 0 || i + dir > last) return;
      onMove(dir);
      // 並べ替えた後は同じ演目の行に留まる（行は key で動くのでフォーカスも付いてくる）
      return;
    }
    const to: Record<string, number> = {
      ArrowUp: Math.max(0, i - 1),
      ArrowDown: Math.min(last, i + 1),
      Home: 0,
      End: last,
    };
    const next = to[e.key];
    if (next === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    onSelect(next);
    focusRow(next);
  };

  const shapes = useMemo(
    () =>
      FORMATIONS.map((f) => ({
        id: f.id,
        content: (
          <>
            <ShapeThumb typeId={f.id} color={f.color} />
            <span>{f.jp}</span>
          </>
        ),
        onSelect: () => onAdd(f.id),
      })),
    [onAdd]
  );

  const first = selectedIndex <= 0;
  const last = selectedIndex >= formations.length - 1;
  const only = formations.length <= 1;
  return (
    <section className="ch-list" aria-label="演目">
      <div className="ch-list-head">
        <h2>演目</h2>
        <div className="ch-tools" role="group" aria-label="選んだ演目の操作">
          {/* 端まで動かしてもフォーカスを失わないよう、disabled ではなく aria-disabled にする */}
          <button
            type="button"
            className="ch-tool"
            aria-disabled={first}
            onClick={() => !first && onMove(-1)}
            aria-label="上へ"
            aria-keyshortcuts="Alt+ArrowUp"
            title="上へ（Alt+↑）"
          >
            <Icon name="up" />
          </button>
          <button
            type="button"
            className="ch-tool"
            aria-disabled={last}
            onClick={() => !last && onMove(1)}
            aria-label="下へ"
            aria-keyshortcuts="Alt+ArrowDown"
            title="下へ（Alt+↓）"
          >
            <Icon name="down" />
          </button>
          <button
            type="button"
            className="ch-tool"
            onClick={onDuplicate}
            aria-label="複製"
            title="複製"
          >
            <Icon name="copy" size={18} />
          </button>
          <button
            type="button"
            className="ch-tool"
            aria-disabled={only}
            onClick={() => !only && onDelete()}
            aria-label="削除"
            title="削除"
          >
            <Icon name="trash" size={18} />
          </button>
        </div>
        <Menu
          className="ch-add"
          button={
            <>
              <Icon name="plus" />
              <span className="ch-add-name">追加</span>
            </>
          }
          buttonClass="ch-tool"
          buttonLabel="追加"
          buttonTitle="演目を追加"
          menuLabel="追加する形"
          items={shapes}
          columns={3}
        />
      </div>
      <ol className="ch-rows" ref={rowsRef}>
        {formations.map((f, i) => (
          <li key={f._uid}>
            <button
              type="button"
              className="form-item"
              aria-current={i === selectedIndex ? 'true' : undefined}
              tabIndex={i === selectedIndex ? 0 : -1}
              onClick={() => onSelect(i)}
              onKeyDown={(e) => onRowKeyDown(e, i)}
            >
              <span className="fi-num">{i + 1}</span>
              <ShapeThumb typeId={f.typeId} color={f.color} />
              <span className="fi-name">{f.jp}</span>
              {i === nowIndex && (
                <span className="fi-now" title="いま映っている演目">
                  <Glyph name="play" size={14} />
                  <VisuallyHidden>（いま映っている）</VisuallyHidden>
                </span>
              )}
              <span className="fi-dur">{fmtClock(f.dur)}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
});
