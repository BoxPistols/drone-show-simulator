import { describe, expect, it } from 'vitest';
import { TRANSITION, motionClock, poseAt } from './formationMotion';
import { FORMATIONS } from './formations';
import { MIN_SEPARATION_M } from './shapes';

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

describe('poseAt', () => {
  const list = FORMATIONS.map((f) => [f.id, f] as const);

  it.each(list)('%s は進み 0 で止まった形と一致する', (_id, f) => {
    const out = new Float32Array(f.targets.length);
    poseAt(f.id, f.targets, 0, out);
    let worst = 0;
    for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i]! - f.targets[i]!));
    expect(worst).toBeLessThan(1e-4);
  });

  it.each(list)('%s は動いている間も機体どうしが 1.5m 以上離れ、海面より上にいる', (_id, f) => {
    const out = new Float32Array(f.targets.length);
    let low = Infinity;
    for (let t = 0; t < f.dur; t += 2.3) {
      poseAt(f.id, f.targets, t, out);
      expect(closest(out), `${t.toFixed(1)} 秒`).toBeGreaterThanOrEqual(MIN_SEPARATION_M);
      for (let o = 1; o < out.length; o += 3) low = Math.min(low, out[o]!);
    }
    expect(low).toBeGreaterThan(4);
  });

  it('熊は動かず、ほかの演目は動く', () => {
    for (const f of FORMATIONS) {
      const out = new Float32Array(f.targets.length);
      poseAt(f.id, f.targets, 5, out);
      let far = 0;
      for (let i = 0; i < out.length; i++) far = Math.max(far, Math.abs(out[i]! - f.targets[i]!));
      if (f.id === 'bear') expect(far).toBe(0);
      else expect(far).toBeGreaterThan(1);
    }
  });
});

describe('motionClock', () => {
  const dur = 40;

  it('着くまでは止まっていて、次へ飛び立つ少しあとに止まる', () => {
    expect(motionClock(-3, dur)).toBe(0);
    expect(motionClock(2.5, dur)).toBe(0);
    const stop = dur - TRANSITION.lead + 1.5;
    expect(motionClock(stop, dur)).toBeCloseTo(motionClock(dur + 6, dur), 6);
  });

  it('途中は実時間と同じ速さで進み、逆戻りしない', () => {
    expect(motionClock(20, dur) - motionClock(19, dur)).toBeCloseTo(1, 6);
    let before = 0;
    for (let t = 0; t <= dur + 6; t += 0.1) {
      const v = motionClock(t, dur);
      expect(v).toBeGreaterThanOrEqual(before - 1e-9);
      before = v;
    }
  });
});
