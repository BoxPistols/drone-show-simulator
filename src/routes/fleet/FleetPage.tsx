import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Icon } from '~/components/icons/Icon';
import { addDays, formatDay } from '~/hooks/dates';
import { saveFile } from '~/hooks/download';
import { isImeKey } from '~/hooks/ime';
import { maintenanceLog, type MaintChange } from '~/hooks/maintenance';
import { useFleet } from '~/hooks/useFleet';
import { SAVE_FAILED } from '~/hooks/usePersistedState';
import { useToast } from '~/hooks/useToast';
import { useToday } from '~/hooks/useToday';
import { useUrlState } from '~/hooks/useUrlState';
import type { Drone } from '~/lib/fleet';
import { DroneDrawer } from './components/DroneDrawer';
import { DroneGrid } from './components/DroneGrid';
import { DroneTable } from './components/DroneTable';
import { FilterBar } from './components/FilterBar';
import {
  filterDrones,
  readFleetView,
  sortDrones,
  writeFleetView,
  type Sort,
  type ViewMode,
} from './fleetView';
import { STATUS_LOOK } from './status';

import './fleet.css';

const VIEWS: readonly { value: ViewMode; label: string; icon: 'grid' | 'list' }[] = [
  { value: 'grid', label: '格子', icon: 'grid' },
  { value: 'table', label: '一覧', icon: 'list' },
];

/** 書き出す記録の中身 */
function recordText(d: Drone, change: MaintChange | undefined, today: string): string {
  const log = maintenanceLog(d, change, today).map(
    (e) => `  ${addDays(today, -e.daysAgo)}  ${e.text}`
  );
  return [
    `${d.id}（${formatDay(today, today)} 時点、見本のデータ）`,
    `状態: ${STATUS_LOOK[d.status].label}`,
    `型式: ${d.model}`,
    `ファームウェア: ${d.firmware}`,
    `電池: ${String(d.bat)}%`,
    `測位: ${d.gpsLock ? 'できている' : 'できていない'}`,
    `電波の強さ: ${String(d.rssi)} dBm`,
    `温度: ${d.temp} °C`,
    `飛行: ${String(d.flights)} 回 / ${d.hours} 時間`,
    '整備の記録:',
    ...log,
    '',
  ].join('\n');
}

export function FleetPage() {
  const today = useToday();
  const { show: showToast } = useToast();
  const { drones, stats, changes, setMaintenance } = useFleet(today);

  const [{ view, filter, q, id }, patch] = useUrlState(readFleetView, writeFleetView);
  const [sort, setSort] = useState<Sort>({ key: 'id', desc: false });
  const shown = useMemo(() => {
    const list = filterDrones(drones, filter, q);
    return view === 'table' ? sortDrones(list, sort) : list;
  }, [drones, filter, q, view, sort]);
  // URL に居ない機体の番号が書いてあれば、選んでいないのと同じに扱う
  const selected = id ? (drones.find((d) => d.id === id) ?? null) : null;
  const selectedId = selected?.id ?? null;

  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const select = useCallback((next: string) => patch({ id: next }), [patch]);

  /** 格子や一覧の中で、タブで止まる 1 か所へフォーカスを移す */
  const focusList = useCallback(
    () =>
      listRef.current
        ?.querySelector<HTMLElement>('[data-row][tabindex="0"], [role="option"][tabindex="0"]')
        ?.focus(),
    []
  );

  const close = useCallback(() => {
    patch({ id: null });
    focusList();
  }, [patch, focusList]);

  // 選んだ機体が画面の外（携帯では詳細の下）に隠れていたら、見える所まで送る
  useEffect(() => {
    if (!selectedId) return;
    listRef.current
      ?.querySelector('[aria-selected="true"], tr.selected')
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, view]);

  // Esc で詳細を閉じる。何も無い所を押した後はフォーカスがページの外にあるので、window で受ける
  useEffect(() => {
    if (!selectedId) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isImeKey(e)) return;
      // 検索欄の Esc は、文字を消すブラウザーの動きに任せる
      if (e.target === searchRef.current && q) return;
      e.preventDefault();
      close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId, q, close]);

  const onSearchKeyDown = (e: KeyboardEvent) => {
    if (isImeKey(e.nativeEvent)) return;
    if (e.key === 'Enter' && q && shown[0]) {
      e.preventDefault();
      patch({ id: shown[0].id });
    } else if (e.key === 'ArrowDown' && shown.length > 0) {
      e.preventDefault();
      focusList();
    }
  };

  const step = (dir: 1 | -1) => {
    if (shown.length === 0) return;
    const at = shown.findIndex((d) => d.id === selectedId);
    const next =
      at < 0 ? (dir === 1 ? 0 : shown.length - 1) : (at + dir + shown.length) % shown.length;
    patch({ id: shown[next]!.id });
  };

  const toggleMaint = (d: Drone) => {
    const status = d.status === 'maint' ? 'standby' : 'maint';
    if (!setMaintenance(d.id, status)) {
      showToast(SAVE_FAILED);
      return;
    }
    showToast(
      status === 'maint' ? `${d.id} を整備に入れました` : `${d.id} の整備を終え、待機に戻しました`
    );
  };

  return (
    <main className={selected ? 'fleet-main has-drawer' : 'fleet-main'} aria-label="機体管理">
      <header className="fleet-header">
        <h1>機体管理</h1>
        <span className="fl-sample">見本のデータ</span>
        <div className="fl-search">
          <Icon name="search" size={18} />
          <input
            ref={searchRef}
            type="search"
            className="ui-input"
            placeholder="機体番号で探す（例 042）"
            value={q}
            onChange={(e) => patch({ q: e.target.value })}
            onKeyDown={onSearchKeyDown}
            aria-label="機体番号で探す"
            autoComplete="off"
            enterKeyHint="search"
          />
        </div>
        <div className="ui-seg" role="radiogroup" aria-label="並べ方">
          {VIEWS.map((v) => (
            <label key={v.value}>
              <input
                type="radio"
                name="fleet-view"
                checked={view === v.value}
                onChange={() => patch({ view: v.value })}
              />
              <Icon name={v.icon} size={18} />
              {v.label}
            </label>
          ))}
        </div>
      </header>

      <div className="fleet-toolbar">
        <FilterBar
          filter={filter}
          total={drones.length}
          stats={stats}
          onChange={(next) => patch({ filter: next })}
        />
        <div className="fl-count" role="status">
          {shown.length} / {drones.length} 機
        </div>
      </div>

      <div className="fleet-body">
        <div className="fleet-list" ref={listRef}>
          {shown.length === 0 ? (
            <div className="fl-empty">
              <p>条件に合う機体がありません</p>
              <button
                type="button"
                className="ui-btn"
                onClick={() => {
                  patch({ filter: 'all', q: '' });
                  searchRef.current?.focus();
                }}
              >
                条件を消す
              </button>
            </div>
          ) : view === 'grid' ? (
            <DroneGrid drones={shown} selectedId={selectedId} onSelect={select} />
          ) : (
            <DroneTable
              drones={shown}
              selectedId={selectedId}
              sort={sort}
              onSort={setSort}
              onSelect={select}
            />
          )}
        </div>
        {selected && (
          <DroneDrawer
            drone={selected}
            today={today}
            change={changes[selected.id]}
            onClose={close}
            onStep={step}
            onToggleMaint={() => toggleMaint(selected)}
            onExport={() => {
              saveFile(`${selected.id}.txt`, recordText(selected, changes[selected.id], today));
              showToast(`${selected.id} の記録を保存しました`);
            }}
          />
        )}
      </div>
    </main>
  );
}
