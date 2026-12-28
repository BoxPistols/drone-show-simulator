import { describe, expect, it } from 'vitest';
import { TRANSITION, motionClock, poseAt } from '~/lib/formationMotion';
import { DRONE_COUNT, FORMATIONS, TOTAL_TIME, formationColors } from '~/lib/formations';
import { MIN_SEPARATION_M } from '~/lib/shapes';
import { IGNITE, SEEK, createFlock, formationAt, minJerk, travelLight } from './flock';

/** 2 機の間の最小の距離（m） */
function closest(p: Float32Array): number {
  let m = Infinity;
  for (let i = 0; i < p.length; i += 3)
    for (let j = i + 3; j < p.length; j += 3) {
      const x = p[i]! - p[j]!;
      const y = p[i + 1]! - p[j + 1]!;
      const z = p[i + 2]! - p[j + 2]!;
      m = Math.min(m, x * x + y * y + z * z);
    }
  return Math.sqrt(m);
}

/** 1 機でいちばん大きいずれ（m） */
function furthest(a: Float32Array, b: Float32Array): number {
  let m = 0;
  for (let o = 0; o < a.length; o += 3)
    m = Math.max(m, Math.hypot(a[o]! - b[o]!, a[o + 1]! - b[o + 1]!, a[o + 2]! - b[o + 2]!));
  return m;
}

/** 演目 k に落ち着いているときの座標（全機が着いたあと、形の動きが local 秒ぶん進んだところ） */
function rested(k: number, local: number): Float32Array {
  const f = FORMATIONS[k]!;
  const out = new Float32Array(DRONE_COUNT * 3);
  poseAt(f.id, f.targets, motionClock(local, f.dur), out);
  return out;
}

const settled = TRANSITION.total - TRANSITION.lead;

describe('minJerk / travelLight', () => {
  it('0 から 1 へ、行き過ぎずに移る', () => {
    expect(minJerk(-1)).toBe(0);
    expect(minJerk(0.5)).toBeCloseTo(0.5);
    expect(minJerk(2)).toBe(1);
    for (let x = 0; x < 1; x += 0.05) expect(minJerk(x + 0.05)).toBeGreaterThan(minJerk(x));
  });

  it('移動の間だけ灯を落とし、出発と到着では元の明るさにする', () => {
    expect(travelLight(0)).toBe(1);
    expect(travelLight(0.5)).toBeLessThan(0.4);
    expect(travelLight(1)).toBe(1);
    expect(travelLight(0.5, 0)).toBe(1);
  });

  it('暗いまま行き先が変わっても、掛け合わせずに、いまの明るさからつなぐ', () => {
    const dark = travelLight(0.5);
    expect(travelLight(0, 1, dark)).toBeCloseTo(dark);
    for (let x = 0; x <= 1; x += 0.05) {
      expect(travelLight(x, 1, dark)).toBeGreaterThan(dark - 1e-9);
    }
    // ほとんど動かない機体は、そのまま明るさが戻る
    expect(travelLight(0.3, 0, dark)).toBeCloseTo(1);
    expect(travelLight(1, 1, dark, 0.5)).toBeCloseTo(0.5);
  });
});

describe('formationAt', () => {
  it('境目ちょうどから次の演目になる', () => {
    expect(formationAt(0)).toBe(0);
    expect(formationAt(FORMATIONS[1]!.start - 0.001)).toBe(0);
    expect(formationAt(FORMATIONS[1]!.start)).toBe(1);
    expect(formationAt(TOTAL_TIME - 0.001)).toBe(FORMATIONS.length - 1);
  });
});

describe('再生中の動き', () => {
  it('描画の回数が違っても、同じ再生位置なら同じ姿になる', () => {
    const until = FORMATIONS[1]!.start + 2;
    const run = (step: (i: number) => number) => {
      const flock = createFlock(30, 'formation', false);
      let t = 30;
      for (let i = 0; t < until; i++) {
        const dt = Math.min(step(i), until - t);
        t += dt;
        flock.update(t, dt);
      }
      return flock;
    };
    const base = run(() => 1 / 60);
    for (const step of [
      () => 1 / 30,
      () => 1 / 120,
      () => 1 / 144,
      (i: number) => [0.004, 0.09, 0.03][i % 3]!,
    ]) {
      const other = run(step);
      expect(furthest(base.positions, other.positions)).toBeLessThan(0.01);
      expect(other.colors[100]).toBeCloseTo(base.colors[100]!, 3);
    }
  });

  it('切り替えの前に動き始め、決めた時間で次の形に着く', () => {
    const next = FORMATIONS[1]!;
    const flock = createFlock(20, 'formation', false);
    flock.update(next.start - TRANSITION.lead, 0.1);
    const leaving = rested(0, FORMATIONS[0]!.dur - TRANSITION.lead);
    expect(furthest(flock.positions, leaving)).toBeLessThan(0.01);
    flock.update(next.start, 0.1);
    expect(furthest(flock.positions, next.targets)).toBeGreaterThan(5);
    flock.update(next.start + settled, 0.1);
    expect(furthest(flock.positions, rested(1, settled))).toBeLessThan(0.01);
  });

  it('終わりから先頭へも、途切れずに移る', () => {
    const flock = createFlock(TOTAL_TIME - 10, 'formation', false);
    const dt = 1 / 60;
    let before = flock.positions.slice();
    let worst = 0;
    for (let t = TOTAL_TIME - 10; t < TOTAL_TIME + 10; t += dt) {
      flock.update(t % TOTAL_TIME, dt);
      worst = Math.max(worst, furthest(flock.positions, before) / dt);
      before = flock.positions.slice();
    }
    // 形になるまでの移動の速さ（m/s）。跳べばこの何十倍にもなる
    expect(worst).toBeLessThan(40);
    expect(furthest(flock.positions, rested(0, 10))).toBeLessThan(0.5);
  });

  it('先頭から終わりまでは、移動の途中も 1.5m より近づかない', () => {
    const flock = createFlock(0.01, 'formation', false);
    for (const f of FORMATIONS.slice(1)) {
      for (let age = 0; age <= TRANSITION.total; age += 0.4) {
        flock.update(f.start - TRANSITION.lead + age, 0.4);
        expect(closest(flock.positions), `${f.id} の ${age.toFixed(1)} 秒目`).toBeGreaterThan(
          MIN_SEPARATION_M
        );
      }
    }
  });

  it('いつでも海面より上にいる', () => {
    const flock = createFlock(0.01, 'formation', false);
    let low = Infinity;
    for (let t = 0; t < TOTAL_TIME; t += 0.7) {
      flock.update(t, 0.7);
      for (let o = 1; o < flock.positions.length; o += 3) low = Math.min(low, flock.positions[o]!);
    }
    expect(low).toBeGreaterThan(3);
  });
});

describe('シーク', () => {
  it('押した瞬間は動かず、停止中でも決めた時間で新しい形に着いて止まる', () => {
    const flock = createFlock(20, 'formation', false);
    const before = flock.positions.slice();
    const t = FORMATIONS[4]!.start + 0.01;
    flock.seek(t, 0);
    expect(furthest(flock.positions, before)).toBe(0);
    expect(flock.busy).toBe(true);
    let spent = 0;
    while (flock.busy && spent < 20) {
      flock.update(t, 0.05);
      spent += 0.05;
    }
    expect(spent).toBeLessThanOrEqual(SEEK + 0.1);
    expect(furthest(flock.positions, rested(4, 0.01))).toBeLessThan(0.01);
  });

  it('描画の回数が違っても、着くまでの道すじが同じ', () => {
    const run = (dt: number, steps: number) => {
      const flock = createFlock(20, 'formation', false);
      flock.seek(FORMATIONS[7]!.start + 0.01, 0);
      for (let i = 0; i < steps; i++) flock.update(FORMATIONS[7]!.start + 0.01, dt);
      return flock.positions;
    };
    expect(furthest(run(1 / 30, 90), run(1 / 144, 432))).toBeLessThan(0.05);
  });

  it('飛んでいる途中のシークでも、位置と速さが急に変わらない', () => {
    const flock = createFlock(20, 'formation', false);
    const dt = 1 / 60;
    let t = FORMATIONS[1]!.start - TRANSITION.lead;
    for (; t < FORMATIONS[1]!.start; t += dt) flock.update(t, dt);
    const at = (shift: number) => {
      flock.update(t + shift, dt);
      return flock.positions.slice();
    };
    const a = at(0);
    const b = at(dt);
    t = FORMATIONS[6]!.start + 0.01;
    flock.seek(t, 1);
    const c = at(dt);
    const jump: number[] = [];
    for (let o = 0; o < a.length; o++) jump.push(Math.abs(c[o]! - 2 * b[o]! + a[o]!) / dt);
    // 1 回の描画の間に変わった速さ（m/s）
    expect(Math.max(...jump)).toBeLessThan(1.5);
  });

  it('続けてシークしても、最後に選んだ形に着く', () => {
    const flock = createFlock(0.01, 'formation', false);
    for (const k of [3, 6, 2]) {
      flock.seek(FORMATIONS[k]!.start + 0.01, 0);
      for (let i = 0; i < 40; i++) flock.update(FORMATIONS[k]!.start + 0.01, 1 / 60);
    }
    for (let i = 0; i < 400; i++) flock.update(FORMATIONS[2]!.start + 0.01, 1 / 60);
    expect(flock.busy).toBe(false);
    expect(furthest(flock.positions, rested(2, 0.01))).toBeLessThan(0.01);
  });

  it('着く前に続けてシークしても、灯は 1 回の移動より暗くならない', () => {
    // 白に近い配色なら、色の移り変わりで明るさがほとんど変わらない
    const flock = createFlock(0.01, 'mono', false);
    const sum = () => flock.colors.reduce((s, v) => s + v, 0);
    const lit = sum();
    let least = Infinity;
    for (const k of [1, 2, 3, 4]) {
      const t = FORMATIONS[k]!.start + 0.01;
      const before = sum();
      flock.seek(t, 0);
      expect(sum()).toBeCloseTo(before, 3); // 押した瞬間は変わらない
      for (let i = 0; i < 24; i++) {
        flock.update(t, 0.05);
        least = Math.min(least, sum() / lit);
      }
    }
    expect(least).toBeGreaterThan(0.2);
    for (let i = 0; i < 130; i++) flock.update(FORMATIONS[4]!.start + 0.01, 0.05);
    const rest = createFlock(FORMATIONS[4]!.start + 0.01, 'mono', false).colors;
    expect(sum()).toBeCloseTo(
      rest.reduce((s, v) => s + v, 0),
      1
    );
  });

  it('シークの着地点では、前の演目からの移動をやり直さない', () => {
    const f = FORMATIONS[5]!;
    const flock = createFlock(0.01, 'formation', false);
    flock.seek(f.start + 0.01, 0);
    for (let i = 0; i < 8; i++) flock.update(f.start + 0.01, 1);
    flock.update(f.start + 1, 1);
    expect(furthest(flock.positions, rested(5, 1))).toBeLessThan(0.01);
  });
});

describe('灯の色', () => {
  it('着いたら演目の色、移動の途中は落とす', () => {
    const want = new Float32Array(DRONE_COUNT * 3);
    formationColors(2, 'formation', want);
    const sum = (c: Float32Array) => c.reduce((s, v) => s + v, 0);
    const flock = createFlock(FORMATIONS[1]!.start + 20, 'formation', false);
    flock.update(FORMATIONS[2]!.start + settled, 0.1);
    expect(sum(flock.colors)).toBeCloseTo(sum(want), 0);
    flock.update(FORMATIONS[2]!.start, 0.1);
    expect(sum(flock.colors)).toBeLessThan(sum(want) * 0.5);
  });

  it('配色を変えると、次の update から色が変わる', () => {
    const flock = createFlock(20, 'formation', false);
    const before = flock.colors.slice();
    flock.setPalette('sakura');
    flock.update(20, 0);
    expect(flock.colors).not.toEqual(before);
  });

  it('最初の点灯は消えた状態から始まり、決めた時間でともり切る。動きを減らす設定ではすぐともる', () => {
    const flock = createFlock(20, 'formation', true);
    expect(Math.max(...flock.colors)).toBe(0);
    expect(flock.busy).toBe(true);
    flock.update(20, IGNITE);
    expect(flock.busy).toBe(false);
    const quick = createFlock(20, 'formation', false);
    expect(quick.busy).toBe(false);
    expect(flock.colors).toEqual(quick.colors);
  });
});
