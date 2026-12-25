import { describe, expect, it } from 'vitest';
import { dprCap, sceneQuality } from './quality';

describe('dprCap', () => {
  it('1.5 倍で頭打ち、軽量モードでは等倍まで', () => {
    expect(dprCap(3, false)).toBe(1.5);
    expect(dprCap(1.25, false)).toBe(1.25);
    expect(dprCap(3, true)).toBe(1);
  });

  it('縮小表示や、値が取れない環境でも 0 にならない', () => {
    expect(dprCap(0.25, false)).toBe(0.5);
    expect(dprCap(0, false)).toBe(1);
    expect(dprCap(NaN, false)).toBe(1);
  });
});

describe('sceneQuality', () => {
  it('等倍以上は high、自動調整で等倍を割ったら mid、軽量モードは lite', () => {
    expect(sceneQuality(1.5, 1.5, false)).toBe('high');
    expect(sceneQuality(1, 1.5, false)).toBe('high');
    expect(sceneQuality(0.75, 1.5, false)).toBe('mid');
    expect(sceneQuality(1, 1, true)).toBe('lite');
  });

  it('もともと等倍に届かない画面では、上限のままなら high', () => {
    expect(sceneQuality(0.8, 0.8, false)).toBe('high');
    expect(sceneQuality(0.75, 0.8, false)).toBe('mid');
  });
});
