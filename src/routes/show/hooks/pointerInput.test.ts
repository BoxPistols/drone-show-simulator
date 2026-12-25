import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenPointer, type PointerInput } from './pointerInput';

let el: HTMLDivElement;
let input: PointerInput;
const on = { onDrag: vi.fn(), onZoom: vi.fn(), onTap: vi.fn() };

interface Init {
  id?: number;
  x?: number;
  y?: number;
  type?: string;
  shift?: boolean;
  /** 押したボタンの番号（0 が左）と、押されているボタン（1 が左） */
  button?: number;
  buttons?: number;
}

function fire(name: string, init: Init = {}) {
  const { id = 1, x = 0, y = 0, type = 'mouse', shift = false, button = 0, buttons = 1 } = init;
  const at = { clientX: x, clientY: y, shiftKey: shift, button, buttons };
  const e = new MouseEvent(name, { ...at, bubbles: true });
  Object.defineProperty(e, 'pointerId', { value: id });
  Object.defineProperty(e, 'pointerType', { value: type });
  el.dispatchEvent(e);
}

beforeEach(() => {
  el = document.createElement('div');
  document.body.appendChild(el);
  input = listenPointer(el, on);
});
afterEach(() => {
  input.dispose();
  el.remove();
  vi.clearAllMocks();
});

describe('listenPointer', () => {
  it('押して離すとクリックになり、Shift も伝える', () => {
    fire('pointerdown', { x: 100, y: 50 });
    fire('pointermove', { x: 102, y: 50 });
    fire('pointerup', { x: 102, y: 50, shift: true });
    expect(on.onTap).toHaveBeenCalledWith({ x: 102, y: 50, pointerType: 'mouse', shiftKey: true });
  });

  it('大きく動かしたらドラッグで、クリックにしない', () => {
    fire('pointerdown', { x: 100, y: 50 });
    expect(input.held).toBe(true);
    fire('pointermove', { x: 130, y: 45 });
    fire('pointermove', { x: 150, y: 45 });
    fire('pointerup', { x: 150, y: 45 });
    expect(on.onDrag.mock.calls).toEqual([
      [30, -5],
      [20, 0],
    ]);
    expect(on.onTap).not.toHaveBeenCalled();
    expect(input.held).toBe(false);
  });

  it('2 本指の間隔で拡大・縮小し、回転やタップにはしない', () => {
    fire('pointerdown', { id: 1, x: 100, y: 0, type: 'touch' });
    fire('pointerdown', { id: 2, x: 200, y: 0, type: 'touch' });
    expect(input.held).toBe(false);
    fire('pointermove', { id: 2, x: 300, y: 0, type: 'touch' });
    expect(on.onZoom).toHaveBeenCalledWith(0.5);
    fire('pointerup', { id: 2, x: 300, y: 0, type: 'touch' });
    // 残った 1 本で続けて回せる
    expect(input.held).toBe(true);
    fire('pointermove', { id: 1, x: 110, y: 0, type: 'touch' });
    expect(on.onDrag).toHaveBeenCalledWith(10, 0);
    fire('pointerup', { id: 1, x: 110, y: 0, type: 'touch' });
    expect(on.onTap).not.toHaveBeenCalled();
  });

  it('ホイールは下へ回すと遠ざかり、行数で届く環境でも同じくらい動く', () => {
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 96, cancelable: true }));
    el.dispatchEvent(new WheelEvent('wheel', { deltaY: 6, deltaMode: 1, cancelable: true }));
    const [[a], [b]] = on.onZoom.mock.calls as [[number], [number]];
    expect(a).toBeGreaterThan(1.05);
    expect(b).toBeCloseTo(a, 6);
  });

  it('マウスを乗せた位置は、押している間と舞台の外では無くなる', () => {
    fire('pointermove', { x: 10, y: 20 });
    expect(input.hover).toEqual({ x: 10, y: 20 });
    expect(input.takeHoverChange()).toBe(true);
    expect(input.takeHoverChange()).toBe(false);
    fire('pointerdown', { x: 10, y: 20 });
    expect(input.hover).toBeNull();
    fire('pointerup', { x: 10, y: 20 });
    fire('pointermove', { x: 12, y: 20 });
    fire('pointerleave');
    expect(input.hover).toBeNull();
    fire('pointermove', { x: 10, y: 20, type: 'touch' });
    expect(input.hover).toBeNull();
  });

  it('マウスは左のボタンだけで動かす', () => {
    fire('pointerdown', { button: 2, buttons: 2 });
    fire('pointermove', { x: 50, buttons: 2 });
    fire('pointerup', { x: 50, button: 2, buttons: 0 });
    expect(input.pressed).toBe(false);
    expect(on.onDrag).not.toHaveBeenCalled();
    expect(on.onTap).not.toHaveBeenCalled();
  });

  it('離した知らせが届かなくても、つかんだままにしない', () => {
    fire('pointerdown', { x: 0 });
    fire('pointermove', { x: 50, buttons: 0 });
    expect(input.held).toBe(false);
    fire('pointermove', { x: 90, buttons: 0 });
    expect(on.onDrag).not.toHaveBeenCalled();
    expect(el.style.cursor).toBe('grab');
    // 指の操作中に別のアプリへ移ったとき
    fire('pointerdown', { type: 'touch' });
    window.dispatchEvent(new Event('blur'));
    expect(input.pressed).toBe(false);
  });

  it('片付けたあとは何も知らせない', () => {
    input.dispose();
    fire('pointerdown', { x: 0, y: 0 });
    fire('pointermove', { x: 50, y: 0 });
    fire('pointerup', { x: 50, y: 0 });
    expect(on.onDrag).not.toHaveBeenCalled();
  });
});
