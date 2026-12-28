import { describe, expect, it } from 'vitest';
import { LIMITS } from './limits';
import { placementOf, positionsOf } from './motion';
import { EYE_M, fitDistance, viewOf } from './scene2d';
import { initialFormations } from './store';

/** 1440×900・1280×720・携帯・タブレットのプレビューの大きさ（px） */
const SIZES = [
  [888, 560],
  [728, 380],
  [390, 218],
  [820, 393],
] as const;

describe('プレビューの投影', () => {
  it.each(SIZES)('%d×%d で、どの演目も画面の中に収まる', (w, h) => {
    const v = viewOf(w, h);
    const widest = { spread: LIMITS.spread.max, altitude: LIMITS.altitude.max };
    for (const f of initialFormations().flatMap((x) => [x, { ...x, ...widest }])) {
      const distance = fitDistance(v, placementOf(f));
      const at = positionsOf(f);
      let side = 0;
      let top = Infinity;
      let bottom = 0;
      for (let i = 0; i < at.length; i += 3) {
        const m = v.focal / (distance - at[i + 2]!);
        const y = v.horizon - (at[i + 1]! - EYE_M) * m;
        side = Math.max(side, Math.abs(at[i]! * m));
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
      expect(side, f.jp).toBeLessThan(w / 2);
      expect(top, f.jp).toBeGreaterThan(0);
      expect(bottom, f.jp).toBeLessThan(h);
    }
  });

  it('高い所ほど上、近いほど大きい', () => {
    const v = viewOf(800, 400);
    const near = fitDistance(v, { top: 115, radius: 55 });
    const far = fitDistance(v, { top: 230, radius: 110 });
    expect(far).toBeGreaterThan(near * 1.5);
    expect(v.horizon).toBeGreaterThan(v.h / 2);
  });
});
