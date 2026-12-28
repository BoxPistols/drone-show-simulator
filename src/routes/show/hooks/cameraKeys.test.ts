import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listenCameraKeys } from './cameraKeys';

const on = {
  onDrag: vi.fn<(dx: number, dy: number) => void>(),
  onZoom: vi.fn<(ratio: number) => void>(),
  onHome: vi.fn<() => void>(),
};
/** ページのショートカットの代わり */
const page = vi.fn();
let stop: () => void;

function press(key: string, init: KeyboardEventInit = {}, target: Element = document.body) {
  target.dispatchEvent(
    new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  );
}
function add(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

beforeEach(() => {
  window.addEventListener('keydown', page);
  stop = listenCameraKeys(on);
});
afterEach(() => {
  stop();
  window.removeEventListener('keydown', page);
  document.body.replaceChildren();
  vi.clearAllMocks();
});

describe('listenCameraKeys', () => {
  it('Shift ＋ 矢印で回し、演目を移るショートカットには渡さない', () => {
    press('ArrowRight', { shiftKey: true });
    press('ArrowUp', { shiftKey: true });
    // 右を向くと絵は左へ、上を向くと絵は下へ流れる
    expect(on.onDrag.mock.calls.map(([x, y]) => [Math.sign(x), Math.sign(y)])).toEqual([
      [-1, 0],
      [0, 1],
    ]);
    expect(page).not.toHaveBeenCalled();
  });

  it('矢印だけ・ほかの修飾キーとの組は、ページやブラウザに任せる', () => {
    press('ArrowRight');
    press('ArrowRight', { shiftKey: true, altKey: true });
    press('ArrowRight', { shiftKey: true, metaKey: true });
    expect(on.onDrag).not.toHaveBeenCalled();
    expect(page).toHaveBeenCalledTimes(3);
  });

  it('PageUp で近づき、PageDown で同じだけ離れる', () => {
    press('PageUp');
    press('PageDown');
    const [near, far] = on.onZoom.mock.calls.map(([ratio]) => ratio);
    expect(near).toBeLessThan(1);
    expect(near! * far!).toBeCloseTo(1, 9);
  });

  it('Home で既定の構図へ戻す。送れる欄の中では、欄の先頭へ送る働きに任せる', () => {
    press('Home');
    expect(on.onHome).toHaveBeenCalledTimes(1);
    expect(page).not.toHaveBeenCalled();
    const box = add('<div style="overflow-y: auto"><button></button></div>');
    Object.defineProperty(box, 'scrollHeight', { value: 900 });
    Object.defineProperty(box, 'clientHeight', { value: 400 });
    press('Home', {}, box.querySelector('button')!);
    expect(on.onHome).toHaveBeenCalledTimes(1);
    expect(page).toHaveBeenCalledTimes(1);
  });

  it('入力欄・スライダー・開いているダイアログの中では働かない', () => {
    for (const html of [
      '<input />',
      '<input type="range" />',
      '<div role="slider" tabindex="0"></div>',
      '<dialog open><button></button></dialog>',
    ]) {
      const box = add(html);
      press('ArrowLeft', { shiftKey: true }, box.querySelector('button') ?? box);
      press('PageDown', {}, box);
      press('Home', {}, box);
    }
    expect(on.onDrag).not.toHaveBeenCalled();
    expect(on.onZoom).not.toHaveBeenCalled();
    expect(on.onHome).not.toHaveBeenCalled();
  });

  it('ボタンにフォーカスがあっても回せるが、送れる欄の中の PageDown は取らない', () => {
    const box = add('<div style="overflow-y: auto"><button></button></div>');
    const button = box.querySelector('button')!;
    press('ArrowLeft', { shiftKey: true }, button);
    expect(on.onDrag).toHaveBeenCalledTimes(1);
    press('PageDown', {}, button);
    expect(on.onZoom).toHaveBeenCalledTimes(1);
    Object.defineProperty(box, 'scrollHeight', { value: 900 });
    Object.defineProperty(box, 'clientHeight', { value: 400 });
    press('PageDown', {}, button);
    expect(on.onZoom).toHaveBeenCalledTimes(1);
  });
});
