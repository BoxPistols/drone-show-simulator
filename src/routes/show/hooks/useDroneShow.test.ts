import { cleanup, renderHook } from '@testing-library/react';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FORMATIONS, TOTAL_TIME } from '~/lib/formations';
import { DEFAULT_PREFS, type ShowState } from '../types';
import type * as Renderer from './renderer';
import { createRenderer } from './renderer';
import { type ShowHandle, useDroneShow } from './useDroneShow';

vi.mock('./renderer', async (original) => ({
  ...(await original<typeof Renderer>()),
  createRenderer: vi.fn(),
}));

const render = vi.fn();
const setSize = vi.fn();
const setPixelRatio = vi.fn();
const forceContextLoss = vi.fn();
const compile = vi.fn();
/** WebGL の context が失われているか */
let lost = false;
/** シェーダーの準備が終わっているか */
let compiled = true;
/** 描画の呼び出しを数えるだけの renderer */
function fakeRenderer(): THREE.WebGLRenderer {
  const unused = [
    'setViewport',
    'setScissor',
    'setScissorTest',
    'setRenderTarget',
    'setClearColor',
    'dispose',
  ];
  return Object.assign(Object.create(THREE.WebGLRenderer.prototype) as THREE.WebGLRenderer, {
    domElement: document.createElement('canvas'),
    ...Object.fromEntries(unused.map((m) => [m, vi.fn()])),
    info: { programs: [{ isReady: () => true }, { isReady: () => compiled }] },
    getContext: () => ({ isContextLost: () => lost }),
    compile,
    render,
    setSize,
    setPixelRatio,
    forceContextLoss,
  });
}

function open(over: Partial<ShowState> = {}) {
  const state: ShowState = {
    ...DEFAULT_PREFS,
    formationIndex: 0,
    showTime: 14,
    playing: true,
    povIndex: -1,
    pips: [],
    ...over,
  };
  const on = {
    onFormationChange: vi.fn(),
    onHudTick: vi.fn(),
    onAutoLite: vi.fn(),
    onUnavailable: vi.fn(),
    onPickDrone: vi.fn(),
    onPipLevel: vi.fn(),
    onPipCoords: vi.fn(),
  };
  const root = document.createElement('div');
  document.body.appendChild(root);
  const handleRef: { current: ShowHandle | null } = { current: null };
  const stageInset = { right: 340, bottom: 80 };
  const options = { stateRef: { current: state }, handleRef, stageInset, ...on };
  const view = renderHook(() => useDroneShow(root, options));
  return { state, on, root, view, handleRef };
}

/** seconds 秒ぶん、描画ループを進める */
const run = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);

/** 操作の部品が画面に出て、舞台を作り終えたところまで進めたもの */
function mount(over: Partial<ShowState> = {}) {
  const made = open(over);
  run(0.05);
  return made;
}

let sky: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  vi.mocked(createRenderer).mockReset().mockReturnValue(fakeRenderer());
  compiled = true;
  lost = false;
  sky = document.createElement('div');
  sky.id = 'stars-bg';
  document.body.appendChild(sky);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.replaceChildren();
});

/** seconds 秒の間に描いた回数 */
function drawsIn(seconds: number): number {
  render.mockClear();
  run(seconds);
  return render.mock.calls.length;
}

describe('いつ描くか', () => {
  it('再生中は毎回描き、一時停止してカメラが止まったら描かない', () => {
    const { state } = mount();
    expect(drawsIn(1)).toBeGreaterThan(50);
    state.playing = false;
    run(4);
    expect(drawsIn(2)).toBe(0);
  });

  it('一時停止中でも、演目を飛ばすと新しい形に着くまで描き、着いたら止まる', () => {
    const { state } = mount({ playing: false });
    run(4);
    expect(drawsIn(1)).toBe(0);
    state.formationIndex = 4;
    state.showTime = FORMATIONS[4]!.start + 0.01;
    expect(drawsIn(3)).toBeGreaterThan(150);
    run(6);
    expect(drawsIn(2)).toBe(0);
  });

  it('一時停止中に見た目の設定を変えると、1 回だけ描き直す', () => {
    const { state } = mount({ playing: false });
    run(4);
    for (const change of [
      { sky: 'dawn' },
      { palette: 'mono' },
      { droneSize: 2 },
      { glow: false },
    ] as const) {
      Object.assign(state, change);
      expect(drawsIn(1)).toBe(1);
    }
  });

  it('画面の大きさが変わったら、同じ回のうちに描き直す（大きさだけ変えて黒いまま見せない）', () => {
    mount({ playing: false });
    run(4);
    setSize.mockClear();
    render.mockClear();
    window.dispatchEvent(new Event('resize'));
    expect(setSize).not.toHaveBeenCalled();
    run(1);
    expect(setSize).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.invocationCallOrder[0]).toBeGreaterThan(
      setSize.mock.invocationCallOrder[0]!
    );
  });

  it('拡大表示などで画素比が変わったら、1.5 倍を上限に解像度を合わせ直す', () => {
    const before = window.devicePixelRatio;
    mount({ playing: false });
    run(1);
    for (const [ratio, want] of [
      [1.25, 1.25],
      [3, 1.5],
    ] as const) {
      Object.defineProperty(window, 'devicePixelRatio', { value: ratio, configurable: true });
      window.dispatchEvent(new Event('resize'));
      run(0.5);
      expect(setPixelRatio).toHaveBeenLastCalledWith(want);
    }
    Object.defineProperty(window, 'devicePixelRatio', { value: before, configurable: true });
  });

  it('失われた WebGL の context が戻ったら、一時停止中でも描き直す', () => {
    const { root } = mount({ playing: false });
    run(4);
    render.mockClear();
    root.querySelector('canvas')!.dispatchEvent(new Event('webglcontextrestored'));
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('失われた context が 4 秒たっても戻らなければ知らせ、戻ったら取り消す', () => {
    const { root, on } = mount();
    const canvas = root.querySelector('canvas')!;
    const tell = (name: string) => canvas.dispatchEvent(new Event(name));
    tell('webglcontextlost');
    run(2);
    tell('webglcontextrestored');
    run(5);
    expect(on.onUnavailable).not.toHaveBeenCalled(); // すぐ戻れば黙っている
    tell('webglcontextlost');
    run(10);
    expect(on.onUnavailable.mock.calls).toEqual([[{ kind: 'lost', detail: '' }]]);
    expect(canvas).not.toBeVisible(); // 失われた canvas は灰色に塗られるので、見せない
    tell('webglcontextrestored');
    expect(on.onUnavailable).toHaveBeenLastCalledWith(null);
    expect(canvas.style.visibility).toBe('');
  });

  it('一周する視点は、一時停止中も描き続ける', () => {
    mount({ playing: false, camera: 'fly' });
    run(4);
    expect(drawsIn(1)).toBeGreaterThan(50);
  });
});

describe('画像の保存', () => {
  /** 描くときに、舞台の中心をどれだけずらしていたか（CSS ピクセル） */
  const shifts = () =>
    render.mock.calls.map(([, camera]) => (camera as THREE.PerspectiveCamera).view);

  it('部品をよけるずらしを外して描いたものを保存し、画面はずらした絵に戻す', () => {
    const { root, handleRef } = mount({ playing: false });
    run(4);
    const canvas = root.querySelector('canvas')!;
    /** 絵を読み出した時点の、ずれの記録 */
    let saved: unknown[] = [];
    const seen: (boolean | undefined)[] = [];
    render.mockReset();
    render.mockImplementation((_scene, camera: THREE.PerspectiveCamera) => {
      seen.push(camera.view?.enabled);
    });
    canvas.toDataURL = () => {
      saved = [...seen];
      return 'data:image/png;base64,';
    };
    expect(handleRef.current!.capture()).toBe('data:image/png;base64,');
    expect(saved).toEqual([false]);
    expect(seen).toEqual([false, true]);
    expect(shifts().at(-1)).toMatchObject({ offsetX: 170, offsetY: 40 });
    render.mockReset();
  });
});

describe('画像を保存できないとき', () => {
  it('context が失われている間は、空の絵を渡さずに null を返す', () => {
    const { handleRef, root } = mount({ playing: false });
    root.querySelector('canvas')!.toDataURL = () => 'data:image/png;base64,';
    lost = true;
    expect(handleRef.current!.capture()).toBeNull();
    lost = false;
    expect(handleRef.current!.capture()).not.toBeNull();
  });
});

describe('機体の無い所', () => {
  const press = (el: Element, x: number, y: number) => {
    const init = { pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, bubbles: true };
    el.dispatchEvent(new PointerEvent('pointerdown', init));
    window.dispatchEvent(new PointerEvent('pointerup', init));
  };
  /** いまのカメラの方位（度） */
  const azimuth = () => {
    const { x, z } = (render.mock.lastCall![1] as THREE.PerspectiveCamera).position;
    return (Math.atan2(x, z) * 180) / Math.PI;
  };

  it('続けて 2 回押すと、回しておいた向きから正面へ戻る', () => {
    const { root, on } = mount({ playing: false });
    const canvas = root.querySelector('canvas')!;
    canvas.getBoundingClientRect = () => new DOMRect(0, 0, 1024, 768);
    run(1);
    for (let i = 0; i < 30; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true }));
    }
    run(3);
    const turned = azimuth();
    expect(Math.abs(turned)).toBeGreaterThan(60);
    press(canvas, 5, 5);
    run(1);
    press(canvas, 5, 5); // 間が空いたら 1 回ずつ
    run(4);
    expect(azimuth()).toBeCloseTo(turned, 1);
    press(canvas, 5, 5);
    press(canvas, 8, 5);
    run(8);
    expect(Math.abs(azimuth())).toBeLessThan(20);
    expect(on.onPickDrone).not.toHaveBeenCalled();
  });
});

describe('再生', () => {
  it('次の演目に入ったら知らせ、通しの終わりから先頭へ戻る', () => {
    const { state, on } = mount({ formationIndex: 8, showTime: TOTAL_TIME - 1 });
    run(2);
    expect(on.onFormationChange.mock.calls).toEqual([[0]]);
    expect(state.showTime).toBeCloseTo(1, 1);
  });

  it('速さの倍率のとおりに進む', () => {
    const { state } = mount({ showTime: 10, speed: 10 });
    run(2);
    expect(state.showTime).toBeCloseTo(30, 0);
  });

  it('数値の知らせは 1 秒に 5 回までで、止まっている間は送らない', () => {
    const { state, on } = mount();
    run(3);
    on.onHudTick.mockClear();
    run(2);
    expect(on.onHudTick.mock.calls.length).toBeGreaterThanOrEqual(9);
    expect(on.onHudTick.mock.calls.length).toBeLessThanOrEqual(10);
    state.playing = false;
    run(4);
    on.onHudTick.mockClear();
    run(2);
    expect(on.onHudTick).not.toHaveBeenCalled();
  });
});

describe('準備と片付け', () => {
  it('舞台は、操作の部品が画面に出たあとに作る。その前に離れたら作らない', () => {
    const { view, root } = open();
    expect(sky.style.background).toContain('linear-gradient');
    run(0.02);
    expect(root.childElementCount).toBe(0);
    view.unmount();
    run(1);
    expect(createRenderer).not.toHaveBeenCalled();
  });

  it('シェーダーの準備が終わるまでは、描かず、再生位置も進めない', () => {
    compiled = false;
    const { state, root } = mount();
    expect(compile).toHaveBeenCalled();
    expect(drawsIn(2)).toBe(0);
    expect(state.showTime).toBe(14);
    // 描く前の canvas で後ろの空を隠さないよう、まだ置かない
    expect(root.querySelector('canvas')).toBeNull();
    compiled = true;
    expect(drawsIn(1)).toBeGreaterThan(50);
    expect(state.showTime).toBeCloseTo(15, 1);
  });

  it('準備の終わりが分からない端末でも、5 秒たったら描き始める', () => {
    compiled = false;
    mount();
    expect(drawsIn(4.8)).toBe(0);
    expect(drawsIn(0.4)).toBeGreaterThan(0);
  });

  it('画面を離れたら描画をやめ、context を手放す', () => {
    const { view, root } = mount();
    run(1);
    view.unmount();
    expect(forceContextLoss).toHaveBeenCalled();
    expect(root.childElementCount).toBe(0);
    expect(drawsIn(1)).toBe(0);
  });

  it('WebGL が使えないときは理由を知らせ、代わりの空だけを塗る', () => {
    const failure = { reason: 'unsupported', detail: '' } as never;
    vi.mocked(createRenderer).mockReturnValue(failure);
    const { on, root } = mount({ sky: 'dawn' });
    expect(on.onUnavailable).toHaveBeenCalledWith(failure);
    expect(root.childElementCount).toBe(0);
    expect(sky.style.background).toContain('linear-gradient');
  });
});
