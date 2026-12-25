import { Icon } from '~/components/icons/Icon';
import type { FleetStats } from '~/lib/fleet';
import type { FleetFilter } from '../fleetView';
import { FILTER_LOOK } from '../status';

const ORDER: readonly FleetFilter[] = ['all', 'active', 'charging', 'standby', 'maint', 'low'];

interface Props {
  filter: FleetFilter;
  total: number;
  stats: FleetStats;
  onChange: (filter: FleetFilter) => void;
}

/** 状態ごとの機体数。押すとその状態だけに絞り込む（格子の印の凡例も兼ねる） */
export function FilterBar({ filter, total, stats, onChange }: Props) {
  const count: Record<FleetFilter, number> = {
    all: total,
    active: stats.active,
    charging: stats.charging,
    standby: stats.standby,
    maint: stats.maint,
    low: stats.lowBat,
  };
  return (
    <div className="fl-filters" role="group" aria-label="状態で絞り込む">
      {ORDER.map((key) => (
        <button
          key={key}
          type="button"
          className={`fl-filter ${FILTER_LOOK[key].tone}`}
          aria-pressed={filter === key}
          onClick={() => onChange(key)}
        >
          <span className="fl-filter-name">
            <Icon name={FILTER_LOOK[key].icon} size={18} />
            {FILTER_LOOK[key].label}
          </span>
          <span className="fl-filter-count">{count[key]}</span>
        </button>
      ))}
    </div>
  );
}
