import { Link } from 'react-router-dom';
import { Icon } from '~/components/icons/Icon';
import { addDays } from '~/hooks/dates';
import { maintenanceLog, type MaintChange } from '~/hooks/maintenance';
import { povHref } from '~/lib/droneId';
import type { Drone } from '~/lib/fleet';
import { BatCell } from './BatCell';
import { FormationPlaces } from './FormationPlaces';
import { StatusTag } from './StatusTag';

interface Props {
  drone: Drone;
  today: string;
  /** この端末で変えた整備の状態。変えていなければ undefined */
  change: MaintChange | undefined;
  onClose: () => void;
  /** 前（-1）か次（1）の機体へ */
  onStep: (dir: 1 | -1) => void;
  onToggleMaint: () => void;
  onExport: () => void;
}

/** `4/18`。整備の記録に付ける短い日付 */
function shortDate(today: string, daysAgo: number): string {
  const [, m, d] = addDays(today, -daysAgo).split('-').map(Number);
  return `${String(m)}/${String(d)}`;
}

/** 1 機の詳細。広い画面では右、携帯では下から重ねる */
export function DroneDrawer({
  drone,
  today,
  change,
  onClose,
  onStep,
  onToggleMaint,
  onExport,
}: Props) {
  const inMaint = drone.status === 'maint';
  return (
    <aside className="drawer" aria-label={`${drone.id} の詳細`}>
      <header className="drw-head">
        <h2>{drone.id}</h2>
        <div className="drw-nav">
          <button
            type="button"
            className="ui-icon-btn"
            aria-label="前の機体"
            onClick={() => onStep(-1)}
          >
            <Icon name="prev" />
          </button>
          <button
            type="button"
            className="ui-icon-btn"
            aria-label="次の機体"
            onClick={() => onStep(1)}
          >
            <Icon name="next" />
          </button>
          <button
            type="button"
            className="ui-icon-btn"
            aria-label={`${drone.id} の詳細を閉じる`}
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="drw-sub">
          <StatusTag status={drone.status} />
          {drone.model}
        </div>
      </header>

      <Link className="ui-btn primary" to={povHref(drone.idx)}>
        <Icon name="eye" />
        この機体の視点で見る
      </Link>

      <section>
        <h3>機体の状態</h3>
        <dl className="ui-rows">
          <div>
            <dt>電池</dt>
            <dd>
              <BatCell v={drone.bat} />
            </dd>
          </div>
          <div>
            <dt>測位</dt>
            <dd>{drone.gpsLock ? 'できている' : 'できていない'}</dd>
          </div>
          <div>
            <dt>電波の強さ</dt>
            <dd>
              {drone.rssi}
              <span className="u">dBm</span>
            </dd>
          </div>
          <div>
            <dt>温度</dt>
            <dd>
              {drone.temp}
              <span className="u">°C</span>
            </dd>
          </div>
          <div>
            <dt>ファームウェア</dt>
            <dd>{drone.firmware}</dd>
          </div>
          <div>
            <dt>飛行</dt>
            <dd>
              {drone.flights}
              <span className="u">回</span> / {drone.hours}
              <span className="u">時間</span>
            </dd>
          </div>
        </dl>
      </section>

      <section>
        <h3>演目での位置</h3>
        <FormationPlaces slot={drone.slot} />
      </section>

      <section>
        <h3>整備の記録</h3>
        <ol className="drw-log">
          {maintenanceLog(drone, change, today).map((e) => (
            <li key={`${String(e.daysAgo)}-${e.text}`}>
              <time dateTime={addDays(today, -e.daysAgo)}>{shortDate(today, e.daysAgo)}</time>
              <Icon name={e.kind === 'done' ? 'check' : 'warning'} size={16} className={e.kind} />
              <span>{e.text}</span>
            </li>
          ))}
        </ol>
        <div className="drw-actions">
          <button type="button" className="ui-btn" onClick={onToggleMaint}>
            <Icon name={inMaint ? 'check' : 'wrench'} />
            {inMaint ? '整備を終える' : '整備に入れる'}
          </button>
          <button type="button" className="ui-btn" onClick={onExport}>
            <Icon name="download" />
            記録を保存
          </button>
        </div>
      </section>
    </aside>
  );
}
