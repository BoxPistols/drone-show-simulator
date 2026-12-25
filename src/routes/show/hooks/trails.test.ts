import { describe, expect, it } from 'vitest';
import { DRONE_COUNT } from '~/lib/formations';
import { createTrails } from './trails';

const N = DRONE_COUNT * 3;

/** 全機が x の向きに speed (m/s) で動く様子を、5 番の機体に乗って、dt 秒ごとに seconds 秒ぶん記録する */
function fly(speed: number, dt: number, seconds: number, drone = 0) {
  const trails = createTrails();
  const at = new Float32Array(N);
  const light = new Float32Array(N).fill(0.5);
  trails.points.visible = true;
  trails.restart(at);
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    for (let o = 0; o < N; o += 3) at[o] = at[o]! + speed * dt;
    trails.record(at, light, dt, 5);
  }
  const { position, color } = trails.points.geometry.attributes;
  /** 1 機の、残っている跡の x（m） */
  const marks: number[] = [];
  for (let i = drone; i < position!.count; i += DRONE_COUNT) {
    if (color!.getX(i) > 0) marks.push(position!.getX(i));
  }
  return marks.sort((a, b) => a - b);
}

describe('残像', () => {
  it('描画の回数が違っても、跡の数と間隔が同じ', () => {
    const base = fly(20, 1 / 60, 3.2);
    // 1.6 は、1 回で尾の長さ（0.96 秒）より長く進む場合。速い再生で描画の間隔が空くと起きる
    for (const dt of [1 / 30, 1 / 120, 0.1, 0.2, 1.6]) {
      const other = fly(20, dt, 3.2);
      expect(other).toHaveLength(base.length);
      other.forEach((x, i) => expect(x).toBeCloseTo(base[i]!, 1));
    }
    expect(base[1]! - base[0]!).toBeCloseTo(20 * 0.06, 2);
  });

  it('乗っている機体の跡は残さない（カメラのすぐ後ろに並んで視界をふさぐ）', () => {
    expect(fly(20, 1 / 60, 2, 4).length).toBeGreaterThan(0);
    expect(fly(20, 1 / 60, 2, 5)).toHaveLength(0);
  });

  it('止まっている機体は跡を残さない', () => {
    expect(fly(0, 1 / 60, 2)).toHaveLength(0);
    expect(fly(0.5, 1 / 60, 2)).toHaveLength(0);
  });
});
