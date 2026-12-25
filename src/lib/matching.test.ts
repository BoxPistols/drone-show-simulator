import { describe, expect, it } from 'vitest';
import { matchTo, permute } from './matching';
import { fCube, fSphere } from './shapes';

const from = fSphere(200);
const shape = fCube(200);

describe('matchTo', () => {
  it('どの点にも 1 機ずつ割り当て、同じ入力なら同じ答えになる', () => {
    const pick = matchTo(from, shape);
    expect([...pick].sort((a, b) => a - b)).toEqual(Array.from({ length: 200 }, (_, i) => i));
    expect(matchTo(from, shape)).toEqual(pick);
  });

  it('どの 2 機も、行き先を入れ替えて近くなることがない（まっすぐ飛べば間隔が 1/√2 より縮まない）', () => {
    const to = permute(shape, matchTo(from, shape));
    let worst = Infinity;
    for (let i = 0; i < from.length; i += 3)
      for (let j = i + 3; j < from.length; j += 3) {
        let dot = 0;
        for (let c = 0; c < 3; c++)
          dot += (from[i + c]! - from[j + c]!) * (to[i + c]! - to[j + c]!);
        worst = Math.min(worst, dot);
      }
    expect(worst).toBeGreaterThan(-0.01);
  });

  it('番号順に結ぶより、飛ぶ距離がずっと短い', () => {
    const total = (to: Float32Array) => {
      let s = 0;
      for (let i = 0; i < to.length; i += 3)
        s += Math.hypot(to[i]! - from[i]!, to[i + 1]! - from[i + 1]!, to[i + 2]! - from[i + 2]!);
      return s;
    };
    expect(total(permute(shape, matchTo(from, shape)))).toBeLessThan(total(shape) * 0.7);
  });
});
