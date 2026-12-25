import { saveFile } from '~/hooks/download';
import { DRONE_COUNT } from '~/lib/formations';
import { droneIdFromIndex } from '~/lib/droneId';
import type { EasingName, EditableFormation } from '~/types/formations';
import { PAD_POINTS, placementOf, positionsOf, routeOf, transitionSeconds } from './motion';
import { startTimes, totalDuration, type Programme } from './store';

/**
 * 書き出すファイルの中身。
 *   astra-flock-show/1        演目の並び。「演目を読み込む」で元に戻せる
 *   astra-flock-flightpath/1  機体ごとの座標。tools/flightpath-replay.mjs が読む
 */

export interface AudioInfo {
  name: string;
  duration: number;
}

/** 書き出した時点の機体の数。available は飛ばせる機体（整備中を除く） */
interface FleetInfo {
  total: number;
  available: number;
}

export function showFile(p: Programme, audio: AudioInfo | null, flyable: number, now: Date) {
  const fleet: FleetInfo = { total: DRONE_COUNT, available: flyable };
  return {
    schema: 'astra-flock-show/1',
    exportedAt: now.toISOString(),
    meta: { bpm: p.bpm, fleet },
    audio,
    formations: p.formations,
  };
}

export interface Keyframe {
  /** 公演の始まりからの時間（秒） */
  t: number;
  /** 位置（m）。y は海面からの高さ、z は観客席の側が正 */
  x: number;
  y: number;
  z: number;
  formation: string;
}

interface FlightPathFormation {
  id: string;
  name: string;
  start: number;
  duration: number;
  /** 使う機数。ほかの機体は、その間は発着場で待つ */
  drones: number;
  /** 次の形へ離れ始める時刻・かける時間（秒）・動きの曲線 */
  transition: { start: number; duration: number; easing: EasingName };
}

export interface FlightPathFile {
  schema: 'astra-flock-flightpath/1';
  exportedAt: string;
  totalDuration: number;
  bpm: number;
  fleet: FleetInfo;
  audio: AudioInfo | null;
  formations: FlightPathFormation[];
  drones: { id: string; idx: number; assigned: boolean; keyframes: Keyframe[] }[];
}

const round = (v: number) => Math.round(v * 100) / 100;

/**
 * 機体ごとの受け持ち。i 番目の演目で d 番の機体がいる点の番号（-1 は発着場）で、最後の 1 つは最初の形へ戻った所。
 * 発着場から出るのは番号の若い機体からなので、使う機体は、いちばん多い演目の機数を超えない
 */
export function dutiesOf(formations: readonly EditableFormation[]): Int16Array[] {
  const counts = formations.map((f) => placementOf(f).count);
  const first = Int16Array.from({ length: DRONE_COUNT }, (_, d) => (d < counts[0]! ? d : -1));
  const out = [first];
  formations.forEach((f, i) => {
    const next = (i + 1) % formations.length;
    const route = routeOf(f, formations[next]!);
    let leaving = counts[i]!; // 発着場から来る分は、点の番号が今の機数から始まる
    out.push(
      out[i]!.map((at) => {
        const from = at >= 0 ? at : leaving < route.length ? leaving++ : -1;
        const to = from >= 0 ? route[from]! : -1;
        return to < counts[next]! ? to : -1;
      })
    );
  });
  return out;
}

/**
 * 機体ごとの座標。演目ごとに「形に着いている時刻」と「次の形へ離れ始める時刻」の 2 点を置き、最後に最初の形へ戻る。
 * 高度・広がり・機数・行き先はプレビューと同じ計算（motion.ts）を通すので、見えたとおりの動きになる。
 *
 * 機数の同じ演目どうしなら、移る途中の機体の間隔は 1m を下回らない（exporters.test.ts で確かめる）。
 * 機数が変わるときと、行きすぎて戻る「弾む」曲線では、近づくことがある
 */
export function flightPathFile(
  p: Programme,
  audio: AudioInfo | null,
  flyable: number,
  now: Date,
  count: number = DRONE_COUNT
): FlightPathFile {
  const starts = startTimes(p.formations);
  const total = totalDuration(p.formations);
  const duties = dutiesOf(p.formations);
  const stops: { t: number; f: EditableFormation; duty: Int16Array }[] = [];
  const formations = p.formations.map((f, i) => {
    const start = starts[i]!;
    const seconds = transitionSeconds(f);
    const leave = start + f.dur - seconds;
    const duty = duties[i]!;
    stops.push({ t: start, f, duty }, { t: leave, f, duty });
    return {
      id: f.typeId,
      name: f.jp,
      start: round(start),
      duration: round(f.dur),
      drones: placementOf(f).count,
      transition: { start: round(leave), duration: round(seconds), easing: f.easing },
    };
  });
  stops.push({ t: total, f: p.formations[0]!, duty: duties[duties.length - 1]! });

  const most = Math.max(...formations.map((f) => f.drones));
  return {
    schema: 'astra-flock-flightpath/1',
    exportedAt: now.toISOString(),
    totalDuration: round(total),
    bpm: p.bpm,
    fleet: { total: DRONE_COUNT, available: flyable },
    audio,
    formations,
    drones: Array.from({ length: count }, (_, i) => ({
      id: droneIdFromIndex(i),
      idx: i,
      assigned: i < most,
      keyframes: stops.map(({ t, f, duty }) => {
        const point = duty[i]!;
        const at = point < 0 ? PAD_POINTS : positionsOf(f);
        const o = (point < 0 ? i : point) * 3;
        return {
          t: round(t),
          x: round(at[o]!),
          y: round(at[o + 1]!),
          z: round(at[o + 2]!),
          formation: f.typeId,
        };
      }),
    })),
  };
}

/** ファイル名に使う日時（2026-01-02-03-04-05）。端末の時刻 */
export function fileStamp(now: Date): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return [
    now.getFullYear(),
    two(now.getMonth() + 1),
    two(now.getDate()),
    two(now.getHours()),
    two(now.getMinutes()),
    two(now.getSeconds()),
  ].join('-');
}

/** JSON をファイルとして渡し、大きさ（バイト）を返す */
export function downloadJson(name: string, data: unknown, indent?: number): number {
  const text = JSON.stringify(data, null, indent);
  saveFile(name, text, 'application/json');
  return new Blob([text]).size;
}
