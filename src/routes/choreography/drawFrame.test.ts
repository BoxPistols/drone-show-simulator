import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { EASING_NAMES } from '~/types/formations';
import { drawFrame, type Stage, stageSteps } from './drawFrame';
import { LIMITS } from './limits';
import { initialFormations, startTimes } from './store';

/** 数でない引数で呼ばれた物。実際のブラウザは、黙って捨てるか例外にする */
const broken: string[] = [];

/** 引数を確かめるだけで、絵は描かない canvas */
function fakeContext(onPaste?: () => void): CanvasRenderingContext2D {
  const calls = {
    drawImage: () => onPaste?.(),
    createImageData: (w: number, h: number) => ({
      data: new Uint8ClampedArray(w * h * 4),
      width: w,
      height: h,
    }),
    createLinearGradient: () => ({ addColorStop: () => undefined }),
    createRadialGradient: () => ({ addColorStop: () => undefined }),
  };
  const values: Record<string, unknown> = {};
  return new Proxy(values, {
    get(_, name: string) {
      if (name in values) return values[name];
      return (...args: number[]) => {
        if (args.some((v) => typeof v === 'number' && !Number.isFinite(v))) broken.push(name);
        return (calls as Record<string, (...a: number[]) => unknown>)[name]?.(...args);
      };
    },
    set(_, name: string, value: unknown) {
      if (name === 'globalAlpha' && !((value as number) >= 0 && (value as number) <= 1)) {
        broken.push(`${name} ${String(value)}`);
      }
      values[name] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('プレビューの 1 コマ', () => {
  const formations = initialFormations();
  let stage: Stage;
  /** 舞台を作る間に、画面へ譲った回数 */
  let pauses = 0;
  /** 1 コマ描いて、画面に貼った画像の枚数を返す */
  const draw = (list: typeof formations, time: number) => {
    let pasted = 0;
    drawFrame(
      fakeContext(() => pasted++),
      stage,
      list,
      startTimes(list),
      time,
      false
    );
    return pasted;
  };

  beforeAll(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext());
    vi.stubGlobal(
      'ImageData',
      class {
        constructor(
          readonly data: Uint8ClampedArray,
          readonly width: number,
          readonly height: number
        ) {}
      }
    );
    const steps = stageSteps(320, 180, 1);
    let step = steps.next();
    while (!step.done) {
      pauses++;
      step = steps.next();
    }
    stage = step.value;
  });
  afterAll(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('舞台は、画面を止めないよう細かく区切って作る', () => {
    // 空と海の行・街・窓・建物の 1 つずつで譲る
    expect(pauses).toBeGreaterThan(300);
  });

  it('使う機数のぶんだけ灯を描く。背景・もや・海で 3 枚を足す', () => {
    expect(draw([{ ...formations[0]!, drones: 100 }], 1)).toBe(100 + 3);
    expect(draw(formations, 1)).toBe(660 + 3);
  });

  it('つまみを端まで動かした演目でも、数でない値や範囲の外の濃さで描かない', () => {
    const small = formations.map((f, i) => ({
      ...f,
      drones: LIMITS.drones.min + i * LIMITS.drones.step,
      spread: LIMITS.spread.min,
      altitude: LIMITS.altitude.min,
      dur: LIMITS.dur.min,
      easing: EASING_NAMES[i % EASING_NAMES.length]!,
    }));
    const large = formations.map((f) => ({
      ...f,
      spread: LIMITS.spread.max,
      altitude: LIMITS.altitude.max,
      speed: LIMITS.speed.min,
    }));
    for (const list of [small, large]) {
      const starts = startTimes(list);
      // 形ができている所と、移り変わりの途中
      list.forEach((f, i) => [0.1, 0.7, 0.95].forEach((k) => draw(list, starts[i]! + f.dur * k)));
    }
    expect(broken).toEqual([]);
  });
});
