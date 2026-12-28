import { describe, expect, it } from 'vitest';
import { DRONE_COUNT, FORMATIONS } from '~/lib/formations';
import { buildViews, placesOf, VIEW_BOX } from './formationView';

describe('演目での位置の図', () => {
  it('どの演目の点も、図の範囲に余白を残して収まる', () => {
    const [left, top, width, height] = VIEW_BOX.split(' ').map(Number) as [
      number,
      number,
      number,
      number,
    ];
    // 点の半径と縁取りの分（m）
    const margin = 3;
    for (let slot = 0; slot < DRONE_COUNT; slot++) {
      for (const { x, y } of placesOf(slot)) {
        expect(x).toBeGreaterThan(left + margin);
        expect(x).toBeLessThan(left + width - margin);
        expect(y).toBeGreaterThan(top + margin);
        expect(y).toBeLessThan(top + height - margin);
      }
    }
  });

  it('演目の順に、全機の点を 1 本にまとめる', () => {
    const views = buildViews();
    expect(views.map((v) => v.name)).toEqual(FORMATIONS.map((f) => f.jp));
    for (const v of views) expect(v.path.match(/M/g)).toHaveLength(DRONE_COUNT);
  });

  it('高さは、観賞ページと同じ座標の値を四捨五入したもの', () => {
    const slot = 41;
    expect(placesOf(slot).map((p) => p.altitude)).toEqual(
      FORMATIONS.map((f) => Math.round(f.targets[slot * 3 + 1]!))
    );
  });
});
