import { memo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import type { Drone } from '~/lib/fleet';
import { LOW_BATTERY } from '../fleetView';
import { gridColumns, nextIndex } from '../gridNav';
import { STATUS_LOOK } from '../status';

/** 格子の 1 マス。660 個あるので、選択やフォーカスが変わったマスだけ描き直す */
const DroneCell = memo(function DroneCell({
  d,
  selected,
  tabbable,
}: {
  d: Drone;
  selected: boolean;
  tabbable: boolean;
}) {
  const look = STATUS_LOOK[d.status];
  const label = `${d.id} ${look.label} 電池 ${String(d.bat)}%`;
  return (
    <li
      id={d.id}
      role="option"
      aria-selected={selected}
      aria-label={label}
      title={label}
      className={`dg-cell ${d.status}`}
      tabIndex={tabbable ? 0 : -1}
    >
      <span className="dg-id">{d.id.slice(3)}</span>
      {/* 稼働中は 600 機あるので、印は CSS の小さな点だけにして絵を作らない */}
      {d.status !== 'active' && <Icon name={look.icon} size={16} />}
      <span className={d.bat < LOW_BATTERY ? 'dg-bat low' : 'dg-bat'}>{d.bat}%</span>
    </li>
  );
});

interface Props {
  drones: readonly Drone[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** マスを 1 つずつ選ぶ操作を親の ul でまとめて受ける。タブで止まるのは 1 マスだけで、中は矢印で動く */
export function DroneGrid({ drones, selectedId, onSelect }: Props) {
  const listRef = useRef<HTMLUListElement>(null);
  const [focusId, setFocusId] = useState<string | null>(null);

  const indexOf = (id: string | null) => (id ? drones.findIndex((d) => d.id === id) : -1);
  // 最後に触ったマス。絞り込みで消えていたら、選んでいる機体、それも無ければ先頭
  const at = Math.max(0, indexOf(focusId) >= 0 ? indexOf(focusId) : indexOf(selectedId));

  const idFrom = (e: { target: EventTarget }) =>
    e.target instanceof Element ? (e.target.closest('[role="option"]')?.id ?? null) : null;

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Enter' || e.key === ' ') {
      const id = idFrom(e);
      if (!id) return;
      e.preventDefault();
      onSelect(id);
      return;
    }
    const next = nextIndex(e.key, at, drones.length, gridColumns(listRef.current));
    const drone = next === null ? undefined : drones[next];
    if (next === null || !drone) return;
    e.preventDefault();
    listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.focus();
    // 詳細を開いている間は、動いた先の機体に差し替える（見比べやすくする）
    if (selectedId) onSelect(drone.id);
  };

  return (
    <ul
      ref={listRef}
      className="drone-grid"
      role="listbox"
      aria-label="機体一覧（格子表示）"
      onClick={(e: MouseEvent) => {
        const id = idFrom(e);
        if (id) onSelect(id);
      }}
      onKeyDown={onKeyDown}
      onFocus={(e) => setFocusId(idFrom(e))}
    >
      {drones.map((d, i) => (
        <DroneCell key={d.id} d={d} selected={d.id === selectedId} tabbable={i === at} />
      ))}
    </ul>
  );
}
