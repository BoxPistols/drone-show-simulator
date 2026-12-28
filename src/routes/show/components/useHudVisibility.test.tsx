import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HUD_IDLE_MS } from './hudVisibility';
import { type HudVisibility, useHudVisibility } from './useHudVisibility';

let hud: HudVisibility;
const onPlay = vi.fn();

function Page({ hold = false }: { hold?: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  hud = useHudVisibility({ rootRef, hold });
  return (
    <>
      <div ref={rootRef} data-testid="page" data-hud={hud.mode}>
        <div className="show-bar">
          <button type="button" onClick={onPlay}>
            再生
          </button>
        </div>
        <div role="dialog" aria-label="設定">
          <input type="range" aria-label="音量" />
        </div>
      </div>
      <button type="button">外</button>
    </>
  );
}

const mode = () => screen.getByTestId('page').dataset.hud;
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** 指やマウスで押して離すまで。フォーカスはブラウザと同じく押した時点で動かす */
function press(el: Element, pointerType: 'mouse' | 'touch') {
  fireEvent.pointerDown(el, { pointerType });
  act(() => (el as HTMLElement).focus());
  fireEvent.pointerUp(el, { pointerType });
  fireEvent.click(el, { detail: 1 });
}

describe('useHudVisibility', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    onPlay.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it('hides after 4 seconds without input and comes back when the mouse moves', () => {
    render(<Page />);
    wait(HUD_IDLE_MS - 1);
    expect(mode()).toBe('shown');
    wait(1);
    expect(mode()).toBe('idle');
    fireEvent.pointerMove(window, { pointerType: 'mouse', screenX: 50, screenY: 50 });
    expect(mode()).toBe('shown');
  });

  it('counts from the last input, not from the first', () => {
    render(<Page />);
    wait(3000);
    fireEvent.wheel(window);
    wait(3000);
    expect(mode()).toBe('shown');
    wait(1000);
    expect(mode()).toBe('idle');
  });

  it('ignores a cursor that only trembles', () => {
    render(<Page />);
    fireEvent.pointerMove(window, { screenX: 100, screenY: 100 });
    wait(HUD_IDLE_MS);
    fireEvent.pointerMove(window, { screenX: 101, screenY: 102 });
    expect(mode()).toBe('idle');
  });

  it('stays while something holds it (paused, settings or help open)', () => {
    const { rerender } = render(<Page hold />);
    wait(HUD_IDLE_MS * 3);
    expect(mode()).toBe('shown');
    // 再開した時点から数え直す
    rerender(<Page />);
    wait(HUD_IDLE_MS - 1);
    expect(mode()).toBe('shown');
    wait(1);
    expect(mode()).toBe('idle');
  });

  it('stays while a control has keyboard focus, and appears when focus arrives by Tab', () => {
    render(<Page />);
    wait(HUD_IDLE_MS);
    expect(mode()).toBe('idle');
    act(() => screen.getByRole('button', { name: '再生' }).focus());
    expect(mode()).toBe('shown');
    wait(HUD_IDLE_MS * 3);
    expect(mode()).toBe('shown');
    act(() => screen.getByRole('button', { name: '外' }).focus());
    wait(HUD_IDLE_MS);
    expect(mode()).toBe('idle');
  });

  it('does not stay just because a button was clicked with the mouse', () => {
    render(<Page />);
    const play = screen.getByRole('button', { name: '再生' });
    press(play, 'mouse');
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(hud.isSoftFocus(play)).toBe(true);
    wait(HUD_IDLE_MS);
    expect(mode()).toBe('idle');
  });

  it('keeps keys on a slider that was grabbed with the mouse inside the settings', () => {
    render(<Page />);
    const slider = screen.getByRole('slider');
    press(slider, 'mouse');
    expect(hud.isSoftFocus(slider)).toBe(false);
  });

  it('a touch only brings the controls back; it does not press the hidden button', () => {
    render(<Page />);
    wait(HUD_IDLE_MS);
    const play = screen.getByRole('button', { name: '再生' });
    fireEvent.pointerDown(play, { pointerType: 'touch' });
    expect(hud.isWakeTap()).toBe(true);
    fireEvent.click(play, { detail: 1 });
    expect(mode()).toBe('shown');
    expect(onPlay).not.toHaveBeenCalled();
    press(play, 'touch');
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('lets assistive tech press a button even while it is faded out', () => {
    render(<Page />);
    wait(HUD_IDLE_MS);
    // 読み上げソフトの「押す」はポインターの種類を持たず、detail が 0
    fireEvent.click(screen.getByRole('button', { name: '再生' }), { detail: 0 });
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('the h key hides on purpose: moving the mouse does not bring it back, Tab and touch do', () => {
    render(<Page />);
    act(() => hud.toggle());
    expect(mode()).toBe('off');
    fireEvent.keyDown(window, { key: 'h' });
    fireEvent.pointerMove(window, { screenX: 300, screenY: 300 });
    expect(mode()).toBe('off');
    act(() => screen.getByRole('button', { name: '再生' }).focus());
    expect(mode()).toBe('shown');
    act(() => hud.toggle());
    fireEvent.pointerDown(window, { pointerType: 'touch' });
    expect(mode()).toBe('shown');
  });

  it('after hiding on purpose, a click brings it back without pressing anything; a drag does not', () => {
    render(<Page />);
    const play = screen.getByRole('button', { name: '再生' });
    act(() => hud.toggle());
    fireEvent.pointerDown(window, { pointerType: 'mouse', button: 0, screenX: 10, screenY: 10 });
    fireEvent.pointerUp(window, { pointerType: 'mouse', screenX: 90, screenY: 10 });
    expect(mode()).toBe('off');
    fireEvent.pointerDown(play, { pointerType: 'mouse', button: 0, screenX: 10, screenY: 10 });
    expect(mode()).toBe('off');
    expect(hud.isWakeTap()).toBe(true); // 舞台を押しても、機体には乗らない
    fireEvent.pointerUp(play, { pointerType: 'mouse', screenX: 11, screenY: 10 });
    fireEvent.click(play, { detail: 1 });
    expect(mode()).toBe('shown');
    expect(onPlay).not.toHaveBeenCalled();
  });

  it('stays while the mouse rests on a control, and counts again after it leaves', () => {
    render(<Page />);
    const play = screen.getByRole('button', { name: '再生' });
    fireEvent.pointerOver(play, { pointerType: 'mouse' });
    wait(HUD_IDLE_MS * 3);
    expect(mode()).toBe('shown');
    fireEvent.pointerOver(screen.getByTestId('page'), { pointerType: 'mouse' });
    wait(HUD_IDLE_MS - 1);
    expect(mode()).toBe('shown');
    wait(1);
    expect(mode()).toBe('idle');
    // 指には「乗せる」が無い
    fireEvent.pointerOver(play, { pointerType: 'touch' });
    fireEvent.wheel(window);
    wait(HUD_IDLE_MS);
    expect(mode()).toBe('idle');
  });

  it('system shortcuts and lone modifier keys do not bring it back', () => {
    render(<Page />);
    wait(HUD_IDLE_MS);
    fireEvent.keyDown(window, { key: 'Shift' });
    fireEvent.keyDown(window, { key: '4', metaKey: true, shiftKey: true });
    expect(mode()).toBe('idle');
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(mode()).toBe('shown');
  });
});
