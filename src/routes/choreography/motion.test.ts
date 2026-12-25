import { describe, expect, it } from 'vitest';
import { DRONE_COUNT, FORMATIONS } from '~/lib/formations';
import { CUBE_YAW, MIN_SEPARATION_M } from '~/lib/shapes';
import { EASING_NAMES, type EditableFormation } from '~/types/formations';
import { LIMITS } from './limits';
import {
  indexAt,
  MIN_CLEARANCE_M,
  momentAt,
  PAD_POINTS,
  placementOf,
  positionsOf,
  routeOf,
  shapeOf,
  slowestSpeed,
  steepest,
  topSpeed,
  transitionSeconds,
} from './motion';
import { initialFormations, startTimes } from './store';

const programme = initialFormations();
const sphere = programme[0]!;
const galaxy = programme[8]!;
const change = (f: EditableFormation, patch: Partial<EditableFormation>) => ({ ...f, ...patch });

/** いちばん近い 2 機の距離と、いちばん低い機体の高さ（m） */
function spacing(at: Float32Array) {
  let near = Infinity;
  let low = Infinity;
  for (let i = 0; i < at.length; i += 3) {
    low = Math.min(low, at[i + 1]!);
    for (let j = 0; j < i; j += 3) {
      const dx = at[i]! - at[j]!;
      const dy = at[i + 1]! - at[j + 1]!;
      const dz = at[i + 2]! - at[j + 2]!;
      near = Math.min(near, dx * dx + dy * dy + dz * dz);
    }
  }
  return { gap: Math.sqrt(near), low };
}

describe('placementOf / positionsOf', () => {
  it('初期値では shapes.ts の形をそのままの大きさと高さで置く', () => {
    for (const f of programme) {
      const base = FORMATIONS.find((b) => b.id === f.typeId)!;
      const at = positionsOf(f);
      for (let i = 0; i < at.length; i++) expect(at[i]).toBeCloseTo(base.targets[i]!, 4);
    }
  });

  it('つまみをどの端まで動かしても、機体の間隔と海面からの高さの下限を守る', () => {
    const { drones, spread, altitude } = LIMITS;
    for (const f of programme) {
      for (const count of [drones.min, 370, 600, drones.max]) {
        for (const wide of [spread.min, spread.max]) {
          const at = change(f, { drones: count, spread: wide, altitude: altitude.min });
          const { gap, low } = spacing(positionsOf(at));
          expect(gap, `${f.jp} ${String(count)}機 広がり${String(wide)}`).toBeGreaterThan(
            MIN_SEPARATION_M - 0.005
          );
          expect(low).toBeGreaterThan(MIN_CLEARANCE_M - 0.005);
        }
      }
    }
  });

  it('高度は全体を上下に動かし、広がりは中心から等しく広げる', () => {
    const base = positionsOf(sphere);
    const high = positionsOf(change(sphere, { altitude: 90 }));
    const wide = positionsOf(change(sphere, { spread: 66, altitude: 80 }));
    for (const i of [0, 100, 659]) {
      expect(high[i * 3 + 1]! - base[i * 3 + 1]!).toBeCloseTo(30, 3);
      expect(high[i * 3]).toBeCloseTo(base[i * 3]!, 3);
      expect(wide[i * 3]).toBeCloseTo(base[i * 3]! * 1.2, 3);
      expect(wide[i * 3 + 1]! - 80).toBeCloseTo((base[i * 3 + 1]! - 60) * 1.2, 3);
    }
  });

  it('機数を減らしても形は欠けない（減らした数で全体を作り直す）', () => {
    for (const f of programme) {
      const full = placementOf(f);
      const few = placementOf(change(f, { drones: 300 }));
      expect(few.count).toBe(300);
      expect(few.width).toBeGreaterThan(full.width * 0.85);
      expect(few.top - few.bottom).toBeGreaterThan((full.top - full.bottom) * 0.8);
    }
  });

  it('立方体は、機数が 12 で割り切れなくても、どの角にも 3 本の辺が届く', () => {
    const [cos, sin] = [Math.cos(CUBE_YAW), Math.sin(CUBE_YAW)];
    for (const drones of [LIMITS.drones.min, 370, 500, 650]) {
      const at = positionsOf(change(programme[6]!, { drones }));
      const pitch = 100 / (Math.ceil(drones / 12) + 1);
      for (let corner = 0; corner < 8; corner++) {
        const [x, y, z] = [1, 2, 4].map((bit) => (corner & bit ? 50 : -50)) as [
          number,
          number,
          number,
        ];
        let near = 0;
        for (let o = 0; o < at.length; o += 3) {
          const dx = at[o]! - (x * cos + z * sin);
          const dz = at[o + 2]! - (z * cos - x * sin);
          if (Math.hypot(dx, at[o + 1]! - 60 - y, dz) < pitch * 2.1) near++;
        }
        expect(near, `${String(drones)}機 角${String(corner)}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('出番のない機体が待つ所は、編隊の奥の低い所に離して並んでいる', () => {
    expect(positionsOf(change(sphere, { drones: 300 }))).toHaveLength(900);
    expect(PAD_POINTS).toHaveLength(DRONE_COUNT * 3);
    for (let i = 0; i < DRONE_COUNT; i++) {
      expect(PAD_POINTS[i * 3 + 1]).toBeLessThan(MIN_CLEARANCE_M);
      expect(PAD_POINTS[i * 3 + 2]).toBeLessThan(-80);
    }
    expect(spacing(PAD_POINTS).gap).toBeGreaterThan(MIN_SEPARATION_M);
  });

  it('下限の値は、画面に出す広がり・高度の下限と同じ', () => {
    const tight = placementOf(change(galaxy, { spread: LIMITS.spread.min }));
    expect(tight.minSpread).toBeGreaterThan(LIMITS.spread.min);
    expect(tight.scale * 55).toBeCloseTo(tight.minSpread, 5);
    expect(shapeOf('galaxy', DRONE_COUNT).gap * tight.scale).toBeGreaterThan(1.499);
  });
});

describe('移り変わり', () => {
  it('時間は 10 秒を速さで割った値で、演目の長さの 6 割まで', () => {
    expect(transitionSeconds({ speed: 1, dur: 40 })).toBe(10);
    expect(transitionSeconds({ speed: 2, dur: 40 })).toBe(5);
    expect(transitionSeconds({ speed: 0.3, dur: 10 })).toBe(6);
  });

  it('つまみの下限の速さで、使える時間をちょうど使い切る', () => {
    for (const dur of [10, 25, 32, 42, 90]) {
      const speed = slowestSpeed(dur);
      const next = transitionSeconds({ speed: speed + 0.1, dur });
      expect(transitionSeconds({ speed, dur }), String(dur)).toBeGreaterThan(next);
      expect(transitionSeconds({ speed: speed - 0.11, dur })).toBeLessThanOrEqual(dur * 0.6);
    }
    expect(slowestSpeed(120)).toBe(LIMITS.speed.min);
    expect(slowestSpeed(5)).toBe(LIMITS.speed.max);
  });

  it('演目の始まりでは形ができていて、終わりで次の形に着く。最後は最初へ戻る', () => {
    const starts = startTimes(programme);
    const start = { index: 0, next: 1, local: 0, progress: 0, mix: 0 };
    expect(momentAt(programme, starts, 0)).toEqual(start);
    expect(momentAt(programme, starts, 31.9).mix).toBe(0); // 42 秒の演目の、終わりの 10 秒より前
    expect(momentAt(programme, starts, 37).mix).toBeCloseTo(0.5, 5);
    expect(momentAt(programme, starts, 41.999).mix).toBeCloseTo(1, 3);
    const last = momentAt(programme, starts, 367);
    expect([last.index, last.next]).toEqual([8, 0]);
  });

  it('補間曲線が、移った割合に効く', () => {
    const starts = startTimes(programme);
    const at = (easing: EditableFormation['easing'], t: number) =>
      momentAt([change(sphere, { easing }), ...programme.slice(1)], starts, t).mix;
    // 移り変わりの 4 分の 1 と、弾む曲線が行きすぎる 6 分の 1 の所
    expect(at('Linear', 34.5)).toBeCloseTo(0.25, 5);
    expect(at('Ease-in', 34.5)).toBeLessThan(0.25);
    expect(at('Ease-out', 34.5)).toBeGreaterThan(0.25);
    expect(at('Elastic', 32 + 10 / 6)).toBeGreaterThan(1);
  });

  it('indexAt は境目ちょうどを次の演目として数える', () => {
    expect([0, 9.99, 10, 29, 500].map((t) => indexAt([0, 10, 30], t))).toEqual([0, 0, 1, 1, 2]);
  });
});

describe('routeOf', () => {
  it('次の形のどの点にも、ちょうど 1 機ずつ飛ぶ。機数が変わる分は発着場と行き来する', () => {
    const few = change(galaxy, { drones: 200 });
    for (const [from, to, n] of [
      [sphere, galaxy, DRONE_COUNT],
      [sphere, few, DRONE_COUNT],
      [few, sphere, DRONE_COUNT],
      [few, change(sphere, { drones: 90 }), 200],
    ] as const) {
      const route = routeOf(from, to);
      expect(route).toHaveLength(n);
      expect(new Set(route).size).toBe(n);
    }
  });

  it('番号順に飛ぶより、移動の合計がずっと短い', () => {
    const total = (route: ArrayLike<number>) => {
      const [a, b] = [positionsOf(sphere), positionsOf(galaxy)];
      let sum = 0;
      for (let i = 0; i < route.length; i++) {
        const j = route[i]!;
        sum += Math.hypot(
          a[i * 3]! - b[j * 3]!,
          a[i * 3 + 1]! - b[j * 3 + 1]!,
          a[i * 3 + 2]! - b[j * 3 + 2]!
        );
      }
      return sum;
    };
    const straight = Array.from({ length: DRONE_COUNT }, (_, i) => i);
    expect(total(routeOf(sphere, galaxy))).toBeLessThan(total(straight) * 0.75);
  });

  it('大きさや高さを変えても、行き先の選び方は変わらない', () => {
    const lifted = change(galaxy, { altitude: 120, spread: 90 });
    expect(routeOf(sphere, lifted)).toBe(routeOf(sphere, galaxy));
  });

  it('同じ形が続くときは、その場から動かない', () => {
    const copy = change(sphere, { _uid: 'copy' });
    expect(Array.from(routeOf(sphere, copy))).toEqual([...Array(DRONE_COUNT).keys()]);
    expect(topSpeed(sphere, copy)).toBe(0);
  });
});

describe('topSpeed', () => {
  it('一定の速さでは、最も長い移動距離 ÷ 時間になる', () => {
    const from = change(sphere, { easing: 'Linear' });
    const to = change(sphere, { altitude: 90 });
    expect(topSpeed(from, to)).toBeCloseTo(30 / 10, 2);
    expect(topSpeed(change(from, { speed: 2 }), to)).toBeCloseTo(30 / 5, 2);
  });

  it('曲線の最も急な所の傾きを掛ける', () => {
    expect(steepest('Linear')).toBeCloseTo(1, 6);
    for (const name of EASING_NAMES) expect(steepest(name)).toBeGreaterThan(0.999);
    expect(steepest('Elastic')).toBeGreaterThan(steepest('Ease-both'));
  });
});
