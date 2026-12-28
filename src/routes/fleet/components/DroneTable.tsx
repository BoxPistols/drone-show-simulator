import { memo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import type { Drone } from '~/lib/fleet';
import type { Sort, SortKey } from '../fleetView';
import { nextIndex } from '../gridNav';
import { STATUS_LOOK } from '../status';
import { BatCell } from './BatCell';

interface Column {
  key: SortKey;
  label: string;
  /** 数の列は右に揃える */
  num?: boolean;
  /** 一覧を置ける幅が足りないときに隠す列。wide から先に隠す（境目は fleet.css の @container） */
  hide?: 'mid' | 'wide';
}

const COLUMNS: readonly Column[] = [
  { key: 'id', label: '機体' },
  { key: 'status', label: '状態' },
  { key: 'bat', label: '電池' },
  { key: 'rssi', label: '電波', num: true, hide: 'wide' },
  { key: 'model', label: '型式', hide: 'mid' },
  { key: 'firmware', label: 'ファームウェア', hide: 'wide' },
  { key: 'flights', label: '飛行回数', num: true, hide: 'mid' },
  { key: 'hours', label: '飛行時間', num: true, hide: 'mid' },
  { key: 'lastMaint', label: '最終整備', num: true },
];

const cellClass = (c: Pick<Column, 'num' | 'hide'>) =>
  [c.num && 'num', c.hide && `hide-${c.hide}`].filter(Boolean).join(' ') || undefined;

const DroneRow = memo(function DroneRow({
  d,
  selected,
  tabbable,
  onSelect,
}: {
  d: Drone;
  selected: boolean;
  tabbable: boolean;
  onSelect: (id: string) => void;
}) {
  const look = STATUS_LOOK[d.status];
  return (
    <tr className={selected ? 'selected' : undefined} onClick={() => onSelect(d.id)}>
      <th scope="row">
        {/* 行のどこを押しても開くが、キーボードと読み上げはこのボタンで扱う（押した通知は行へ伝わる） */}
        <button
          type="button"
          data-row={d.id}
          tabIndex={tabbable ? 0 : -1}
          aria-current={selected ? 'true' : undefined}
        >
          {d.id}
        </button>
      </th>
      <td>
        <span className={`dt-state ${look.tone}`}>
          <Icon name={look.icon} size={16} />
          {look.label}
        </span>
      </td>
      <td>
        <BatCell v={d.bat} />
      </td>
      <td className="num hide-wide">
        {d.rssi}
        <span className="u">dBm</span>
      </td>
      <td className="hide-mid">{d.model}</td>
      <td className="hide-wide">{d.firmware}</td>
      <td className="num hide-mid">
        {d.flights}
        <span className="u">回</span>
      </td>
      <td className="num hide-mid">
        {d.hours}
        <span className="u">時間</span>
      </td>
      <td className="num">
        {d.lastMaint === 0 ? (
          '今日'
        ) : (
          <>
            {d.lastMaint}
            <span className="u">日前</span>
          </>
        )}
      </td>
    </tr>
  );
});

interface Props {
  drones: readonly Drone[];
  selectedId: string | null;
  sort: Sort;
  onSort: (sort: Sort) => void;
  onSelect: (id: string) => void;
}

/** 一覧。見出しを押すと並べ替え、行は上下の矢印で動く（タブで止まるのは 1 行だけ） */
export function DroneTable({ drones, selectedId, sort, onSort, onSelect }: Props) {
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const indexOf = (id: string | null) => (id ? drones.findIndex((d) => d.id === id) : -1);
  const at = Math.max(0, indexOf(focusId) >= 0 ? indexOf(focusId) : indexOf(selectedId));

  const rowIdFrom = (target: EventTarget) =>
    target instanceof HTMLElement && target.dataset.row ? target.dataset.row : null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || !rowIdFrom(e.target)) return;
    const next = nextIndex(e.key, at, drones.length, 1, 12);
    const drone = next === null ? undefined : drones[next];
    if (next === null || !drone) return;
    e.preventDefault();
    bodyRef.current?.querySelectorAll<HTMLElement>('[data-row]')[next]?.focus();
    if (selectedId) onSelect(drone.id);
  };

  return (
    <div
      role="presentation"
      onKeyDown={onKeyDown}
      onFocus={(e) => {
        const id = rowIdFrom(e.target);
        if (id) setFocusId(id);
      }}
    >
      <table className="dt">
        <thead>
          <tr>
            {COLUMNS.map((c) => {
              const on = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  className={cellClass(c)}
                  aria-sort={on ? (sort.desc ? 'descending' : 'ascending') : undefined}
                >
                  <button
                    type="button"
                    onClick={() => onSort({ key: c.key, desc: on ? !sort.desc : false })}
                  >
                    {c.label}
                    {on && <Icon name={sort.desc ? 'down' : 'up'} size={16} />}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={bodyRef}>
          {drones.map((d, i) => (
            <DroneRow
              key={d.id}
              d={d}
              selected={d.id === selectedId}
              tabbable={i === at}
              onSelect={onSelect}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
