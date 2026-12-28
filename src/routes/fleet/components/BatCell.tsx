import { LOW_BATTERY } from '../fleetView';

interface Props {
  /** 電池の残量（%） */
  v: number;
}

/** 電池の残量。残りわずかのときは棒の色だけでなく、数字も太くする */
export function BatCell({ v }: Props) {
  return (
    <div
      className={v < LOW_BATTERY ? 'bat-cell low' : 'bat-cell'}
      role="img"
      aria-label={`バッテリー ${String(v)}%`}
    >
      <div className="bat-bar" aria-hidden="true">
        <div className="bat-fill" style={{ width: `${String(v)}%` }} />
      </div>
      <div className="bat-v">{v}%</div>
    </div>
  );
}
