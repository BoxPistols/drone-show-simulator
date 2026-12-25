import { describe, expect, it } from 'vitest';
import { DRONE_COUNT } from '~/lib/formations';
import { dutiesOf, fileStamp, flightPathFile, showFile } from './exporters';
import { PAD_POINTS, positionsOf } from './motion';
import { programmeText, readProgramme } from './programme';
import { initialFormations, totalDuration } from './store';

const at = new Date(2026, 0, 2, 3, 4, 5);
const base = initialFormations().slice(0, 3);
/** 飛ばせる機体の数。整備中の機体が 10 機のとき */
const FLYABLE = 650;

describe('機体ごとの経路の書き出し', () => {
  it('演目ごとに「着く」「離れる」の 2 点と、最後に最初の形へ戻る点を全機に付ける', () => {
    const file = flightPathFile({ formations: base, bpm: 120 }, null, FLYABLE, at);
    expect(file.schema).toBe('astra-flock-flightpath/1');
    expect(file.drones).toHaveLength(DRONE_COUNT);
    // tools/flightpath-replay.mjs は、全機の点の数が同じことを前提に読む
    for (const d of file.drones) expect(d.keyframes).toHaveLength(base.length * 2 + 1);
    const { keyframes } = file.drones[0]!;
    // 42 秒・38 秒・36 秒。離れるのは終わりの 10 秒前
    expect(keyframes.map((k) => k.t)).toEqual([0, 32, 42, 70, 80, 106, 116]);
    expect(file.totalDuration).toBe(totalDuration(base));
    // 最後は、全機がそろって最初の形になる（同じ機体が同じ場所へ戻るとは限らない）
    const places = (k: number) =>
      file.drones.map(({ keyframes: ks }) => [ks[k]!.x, ks[k]!.y, ks[k]!.z].join()).sort();
    expect(places(6)).toEqual(places(0));
  });

  it('高度・広がりが座標に入る', () => {
    const plain = flightPathFile({ formations: [base[0]!], bpm: 120 }, null, FLYABLE, at);
    const moved = flightPathFile(
      { formations: [{ ...base[0]!, altitude: 100, spread: 77 }], bpm: 120 },
      null,
      FLYABLE,
      at
    );
    const a = plain.drones[0]!.keyframes[0]!;
    const b = moved.drones[0]!.keyframes[0]!;
    expect(b.x).toBeCloseTo(a.x * 1.4, 1);
    expect(b.y).toBeCloseTo((a.y - 60) * 1.4 + 100, 1);
  });

  it('機数は演目ごとに書き、どの演目にも出ない機体だけを予備にする', () => {
    const formations = [
      { ...base[0]!, drones: 200 },
      { ...base[1]!, drones: 400 },
      { ...base[2]!, drones: 300 },
    ];
    const file = flightPathFile({ formations, bpm: 120 }, null, FLYABLE, at);
    expect(file.formations.map((f) => f.drones)).toEqual([200, 400, 300]);
    expect(file.drones.filter((d) => d.assigned)).toHaveLength(400);
    // 出番のない間は、発着場（高さ 1m）の自分の場所で待つ
    const waiting = file.drones[350]!.keyframes[0]!;
    expect([waiting.x, waiting.y, waiting.z]).toEqual(
      [0, 1, 2].map((c) => Math.round(PAD_POINTS[350 * 3 + c]! * 100) / 100)
    );
    expect(file.drones[350]!.keyframes[2]!.y).toBeGreaterThan(5);
    [200, 400, 300, 200].forEach((n, i) => {
      const at = file.drones.map((d) => d.keyframes[i * 2]!);
      expect(at.filter((k) => k.y > 1)).toHaveLength(n);
    });
  });

  it('機数の同じ演目どうしなら、移る途中も 1m より近づかない', () => {
    const show = initialFormations();
    const duties = dutiesOf(show);
    const at = new Float32Array(DRONE_COUNT * 3);
    show.forEach((f, i) => {
      const a = positionsOf(f);
      const b = positionsOf(show[(i + 1) % show.length]!);
      const [from, to] = [duties[i]!, duties[i + 1]!];
      let near = Infinity;
      for (let s = 0; s <= 1; s += 0.1) {
        for (let k = 0; k < at.length; k++) {
          const d = Math.floor(k / 3);
          at[k] = a[from[d]! * 3 + (k % 3)]! * (1 - s) + b[to[d]! * 3 + (k % 3)]! * s;
        }
        for (let p = 0; p < at.length; p += 3) {
          for (let q = 0; q < p; q += 3) {
            const dx = at[p]! - at[q]!;
            const dy = at[p + 1]! - at[q + 1]!;
            const dz = at[p + 2]! - at[q + 2]!;
            near = Math.min(near, dx * dx + dy * dy + dz * dz);
          }
        }
      }
      expect(Math.sqrt(near), f.jp).toBeGreaterThan(1);
    });
  });

  it('移り変わりの時刻と曲線を書く', () => {
    const formations = [{ ...base[0]!, speed: 2, easing: 'Elastic' as const }, base[1]!];
    const file = flightPathFile({ formations, bpm: 120 }, null, FLYABLE, at);
    expect(file.formations[0]!.transition).toEqual({ start: 37, duration: 5, easing: 'Elastic' });
  });
});

describe('演目の書き出し', () => {
  it('書き出した中身を読み込むと元に戻る', () => {
    const programme = { formations: base, bpm: 88 };
    const file = showFile(programme, { name: 'song.mp3', duration: 100 }, FLYABLE, at);
    const res = readProgramme(JSON.parse(JSON.stringify(file)));
    expect(res.ok && programmeText(res.programme)).toBe(programmeText(programme));
    expect(res.ok && res.audioName).toBe('song.mp3');
  });

  it('飛ばせる機体の数を、どちらのファイルにも書く', () => {
    const programme = { formations: base, bpm: 120 };
    const fleet = { total: DRONE_COUNT, available: FLYABLE };
    expect(showFile(programme, null, FLYABLE, at).meta.fleet).toEqual(fleet);
    expect(flightPathFile(programme, null, FLYABLE, at, 1).fleet).toEqual(fleet);
  });

  it('ファイル名の日時は端末の時刻', () => {
    expect(fileStamp(at)).toBe('2026-01-02-03-04-05');
  });
});
