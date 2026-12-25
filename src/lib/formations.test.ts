import { describe, expect, it, vi } from 'vitest';
import { PALETTE_KEYS, THEME_PALETTE_KEYS } from '~/types/formations';
import { hexToLinear } from './colorRamp';
import {
  DRONE_COUNT,
  FLEET,
  FORMATIONS,
  PALETTES,
  SKIES,
  TOTAL_TIME,
  findFormation,
  formationColors,
  isFormationId,
} from './formations';
import { BEAR, CENTER_Y, DNA, HEART, MIN_SEPARATION_M, bearPart, fBear } from './shapes';

describe('FORMATIONS', () => {
  it('exposes the canonical 660-drone count', () => {
    expect(DRONE_COUNT).toBe(660);
  });

  it('contains 9 演目 with unique ids', () => {
    expect(FORMATIONS).toHaveLength(9);
    const ids = FORMATIONS.map((f) => f.id);
    expect(new Set(ids).size).toBe(9);
  });

  it('places bear at index 4 (middle) and galaxy as finale', () => {
    expect(FORMATIONS[4]?.id).toBe('bear');
    expect(FORMATIONS[FORMATIONS.length - 1]?.id).toBe('galaxy');
  });

  it('pre-computes Float32Array targets of length DRONE_COUNT*3', () => {
    for (const f of FORMATIONS) {
      expect(f.targets).toBeInstanceOf(Float32Array);
      expect(f.targets.length).toBe(DRONE_COUNT * 3);
    }
  });

  it('座標は、どの演目から求めても同じになる（使う演目までを、その場で求めるため）', async () => {
    const inOrder = FORMATIONS.map((f) => f.targets);
    vi.resetModules();
    const fresh = await import('./formations');
    expect(fresh.FORMATIONS[8]!.targets).toEqual(inOrder[8]);
    expect(fresh.FORMATIONS[3]!.targets).toEqual(inOrder[3]);
    expect(fresh.FORMATIONS[3]!.targets).not.toBe(inOrder[3]);
  });

  it('has TOTAL_TIME equal to sum of formation durations', () => {
    const sum = FORMATIONS.reduce((s, f) => s + f.dur, 0);
    expect(TOTAL_TIME).toBe(sum);
  });

  it('has cumulative monotonic start times', () => {
    let prevEnd = 0;
    for (const f of FORMATIONS) {
      expect(f.start).toBe(prevEnd);
      prevEnd += f.dur;
    }
  });

  it('produces finite positions for every drone (no NaN)', () => {
    for (const f of FORMATIONS) {
      for (let i = 0; i < f.targets.length; i++) {
        expect(Number.isFinite(f.targets[i])).toBe(true);
      }
    }
  });

  it('keeps positions within plausible world bounds (x/z ±200, y -20..250)', () => {
    for (const f of FORMATIONS) {
      for (let i = 0; i < f.targets.length; i += 3) {
        const x = f.targets[i]!;
        const y = f.targets[i + 1]!;
        const z = f.targets[i + 2]!;
        expect(Math.abs(x)).toBeLessThan(200);
        expect(y).toBeGreaterThanOrEqual(-20);
        expect(y).toBeLessThan(250);
        expect(Math.abs(z)).toBeLessThan(200);
      }
    }
  });

  it('どの機体も海面から 4.9m 以上、上端は 140m まで', () => {
    for (const f of FORMATIONS) {
      const ys = Array.from({ length: DRONE_COUNT }, (_, i) => f.targets[i * 3 + 1]!);
      expect(Math.min(...ys)).toBeGreaterThan(4.9);
      expect(Math.max(...ys)).toBeLessThan(140);
    }
  });

  it('二重螺旋は 22 機ごとに 1 段で、そのうち 6 機がラング', () => {
    const { targets } = findFormation('dna')!;
    let rungs = 0;
    for (let i = 0; i < targets.length; i += 3) {
      if (Math.hypot(targets[i]!, targets[i + 2]!) < DNA.radius * 0.9) rungs++;
    }
    expect(rungs).toBe((DRONE_COUNT / 22) * 6);
  });
});

/** 演目の、機体ごとの色（線形の RGB）と位置 */
function lit(id: string, palette: (typeof PALETTE_KEYS)[number] = 'formation', t = 0) {
  const f = findFormation(id)!;
  const colors = new Float32Array(DRONE_COUNT * 3);
  formationColors(FORMATIONS.indexOf(f), palette, colors, t);
  return Array.from({ length: DRONE_COUNT }, (_, i) => ({
    x: f.targets[i * 3]!,
    y: f.targets[i * 3 + 1]!,
    z: f.targets[i * 3 + 2]!,
    r: colors[i * 3]!,
    g: colors[i * 3 + 1]!,
    b: colors[i * 3 + 2]!,
    light: colors[i * 3]! + colors[i * 3 + 1]! + colors[i * 3 + 2]!,
  }));
}
const mean = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;

describe('formationColors', () => {
  it.each(PALETTE_KEYS)('%s は全演目・全機に 0 から 1 の色を付け、消えた機体を作らない', (key) => {
    for (const f of FORMATIONS) {
      for (const d of lit(f.id, key)) {
        expect(Math.min(d.r, d.g, d.b)).toBeGreaterThanOrEqual(0);
        expect(Math.max(d.r, d.g, d.b)).toBeLessThanOrEqual(1);
        expect(d.light).toBeGreaterThan(0.05);
      }
    }
  });

  it('隣り合う機体の色は近い（番号順にばらまかない）', () => {
    for (const id of ['sphere', 'helix', 'torus', 'wave', 'galaxy']) {
      const drones = lit(id);
      const near: number[] = [];
      for (const a of drones) {
        let best = Infinity;
        let diff = 0;
        for (const b of drones) {
          const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
          if (d === 0 || d >= best) continue;
          best = d;
          diff = Math.max(Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
        }
        near.push(diff);
      }
      expect(mean(near), id).toBeLessThan(0.08);
    }
  });

  it('演目ごとに色が違い、テーマの配色ではどの演目も同じ色の並びになる', () => {
    const tone = (id: string, key: (typeof PALETTE_KEYS)[number]) => {
      const d = lit(id, key);
      return [mean(d.map((v) => v.r)), mean(d.map((v) => v.g)), mean(d.map((v) => v.b))];
    };
    const far = (a: number[], b: number[]) => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
    expect(far(tone('heart', 'formation'), tone('sphere', 'formation'))).toBeGreaterThan(0.3);
    expect(far(tone('heart', 'aurora'), tone('sphere', 'aurora'))).toBeLessThan(0.3);
  });

  it('テーマの配色の端の色は、見本に出す 4 色のどれか', () => {
    for (const key of THEME_PALETTE_KEYS) {
      const swatch = PALETTES[key].colors.map(hexToLinear);
      const drones = lit('sphere', key).sort((a, b) => a.y - b.y);
      for (const d of [drones[0]!, drones[drones.length - 1]!]) {
        const gap = Math.min(
          ...swatch.map(([r, g, b]) =>
            Math.max(Math.abs(r - d.r), Math.abs(g - d.g), Math.abs(b - d.b))
          )
        );
        expect(gap, key).toBeLessThan(0.02);
      }
    }
  });

  it('熊は、目と輪郭が頭の中よりはっきり明るい', () => {
    const by = (part: string) =>
      mean(
        lit('bear')
          .filter((d) => bearPart(d.x, d.y - CENTER_Y) === part)
          .map((d) => d.light)
      );
    expect(by('eye')).toBeGreaterThan(by('fill') * 3);
    expect(by('outline')).toBeGreaterThan(by('fill') * 2);
    expect(by('nose')).toBeGreaterThan(by('fill') * 2);
  });

  it('心臓は外側の輪郭が濃く、内側ほど淡い', () => {
    const drones = lit('heart');
    /** 白っぽさ（赤に対する緑の割合） */
    const pale = (layer: number) =>
      mean(drones.filter((d) => Math.round(d.z / HEART.relief) === layer).map((d) => d.g / d.r));
    expect(pale(0)).toBeLessThan(pale(1));
    expect(pale(1)).toBeLessThan(pale(2));
  });

  it('波紋の色は波と一緒に動き、ほかの演目の色は時刻で変わらない', () => {
    expect(lit('wave', 'formation', 0)).not.toEqual(lit('wave', 'formation', 2));
    expect(lit('sphere', 'formation', 0)).toEqual(lit('sphere', 'formation', 2));
  });
});

describe('FLEET snapshot', () => {
  it('sums status counts to total', () => {
    const { total, active, charging, standby, maint } = FLEET;
    expect(active + charging + standby + maint).toBe(total);
    expect(total).toBe(660);
  });
});

// 2機の間の最小距離（m）。重なる機体があると実機では飛ばせない
function minSeparation(p: Float32Array): number {
  let m = Infinity;
  for (let i = 0; i < p.length; i += 3)
    for (let j = i + 3; j < p.length; j += 3)
      m = Math.min(m, Math.hypot(p[i]! - p[j]!, p[i + 1]! - p[j + 1]!, p[i + 2]! - p[j + 2]!));
  return m;
}

describe('機体の間隔', () => {
  it.each(FORMATIONS.map((f) => [f.id, f] as const))(
    '%s は全機が MIN_SEPARATION_M 以上離れている',
    (_id, f) => {
      expect(minSeparation(f.targets)).toBeGreaterThanOrEqual(MIN_SEPARATION_M);
    }
  );

  // 熊は頭の点が足りないと残りを原点に重ねていた（#51）。機数を変えても離れている
  it.each([60, 330, 1000, 1500])('熊は %i 機でも全機が MIN_SEPARATION_M 以上離れている', (n) => {
    expect(minSeparation(fBear(n))).toBeGreaterThanOrEqual(MIN_SEPARATION_M);
  });
});

describe('熊の部品', () => {
  it('左右の目と、鼻・マズルに十分な機数を置く', () => {
    const { targets } = findFormation('bear')!;
    const count: Record<string, number> = {};
    for (let i = 0; i < targets.length; i += 3) {
      const x = targets[i]!;
      const part = bearPart(x, targets[i + 1]! - CENTER_Y);
      const key = part === 'eye' ? (x < 0 ? 'left' : 'right') : part;
      count[key] = (count[key] ?? 0) + 1;
    }
    expect(count.left).toBeGreaterThanOrEqual(20);
    expect(count.right).toBe(count.left);
    expect(count.nose).toBeGreaterThanOrEqual(24);
    expect(count.muzzle).toBeGreaterThanOrEqual(36);
    expect(count.outline).toBeGreaterThanOrEqual(160);
  });

  it('目のまわりは空けてある（目が頭の中の光に埋もれない）', () => {
    const { targets } = findFormation('bear')!;
    for (let i = 0; i < targets.length; i += 3) {
      const far = Math.hypot(
        Math.abs(targets[i]!) - BEAR.eye.x,
        targets[i + 1]! - CENTER_Y - BEAR.eye.y
      );
      expect(far < BEAR.eye.r * 1.1 || far >= BEAR.eye.clear - 0.01).toBe(true);
    }
  });
});

describe('PALETTES', () => {
  it('「演目の色」と 5 つのテーマがあり、見本はどれも 4 色', () => {
    expect(Object.keys(PALETTES)).toEqual([...PALETTE_KEYS]);
    expect(PALETTE_KEYS).toEqual(['formation', ...THEME_PALETTE_KEYS]);
    expect(THEME_PALETTE_KEYS).toHaveLength(5);
    for (const k of PALETTE_KEYS) expect(PALETTES[k].colors).toHaveLength(4);
  });
});

describe('SKIES', () => {
  it('has 3 entries with 3-color background gradients', () => {
    const keys = Object.keys(SKIES);
    expect(keys).toHaveLength(3);
    for (const k of keys) {
      expect(SKIES[k as keyof typeof SKIES].bg).toHaveLength(3);
    }
  });
});

describe('helpers', () => {
  it('findFormation returns the matching formation', () => {
    expect(findFormation('bear')?.jp).toBe('熊');
    expect(findFormation('does-not-exist')).toBeUndefined();
  });

  it('isFormationId narrows correctly', () => {
    expect(isFormationId('sphere')).toBe(true);
    expect(isFormationId('foo')).toBe(false);
  });
});
