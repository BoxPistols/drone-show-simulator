import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CameraMode } from '../types';
import { useDroneViews } from './useDroneViews';

interface Setup {
  pov?: number | null;
  invalidPov?: string | null;
  pips?: number[];
  camera?: CameraMode;
  maxPips?: number;
  lite?: boolean;
}

function setup({
  pov = null,
  invalidPov = null,
  pips = [],
  camera = 'orbit',
  maxPips = 4,
  lite = false,
}: Setup = {}) {
  const notify = vi.fn();
  const { result } = renderHook(() => {
    const [mode, setMode] = useState<CameraMode>(camera);
    const views = useDroneViews({
      urlView: { pov, invalidPov, pips },
      camera: mode,
      setCamera: setMode,
      currentAct: () => 0,
      maxPips,
      lite,
      notify,
    });
    return { mode, ...views };
  });
  return { result, notify };
}

describe('useDroneViews', () => {
  it('starts from the URL and drops the ridden drone from the PiPs', () => {
    const { result } = setup({ pov: 41, pips: [9, 41, 199], camera: 'drone' });
    expect(result.current.povIndex).toBe(41);
    expect(result.current.pips).toEqual([9, 199]);
  });

  it('picks a drone when the saved view is a drone without one, or when switching to it', () => {
    expect(setup({ camera: 'drone' }).result.current.povIndex).toBeGreaterThanOrEqual(0);
    const { result } = setup();
    expect(result.current.povIndex).toBe(-1);
    act(() => result.current.changeCamera('drone'));
    expect(result.current.mode).toBe('drone');
    expect(result.current.povIndex).toBeGreaterThanOrEqual(0);
  });

  it('riding a PiP drone removes that PiP; promoting swaps it with the main view', () => {
    const { result } = setup({ pov: 1, pips: [2, 3], camera: 'drone' });
    act(() => result.current.ride(2));
    expect([result.current.povIndex, result.current.pips]).toEqual([2, [3]]);
    act(() => result.current.promotePip(3));
    expect([result.current.povIndex, result.current.pips]).toEqual([3, [2]]);
  });

  it('steps through the IDs', () => {
    const { result } = setup({ pov: 5, camera: 'drone' });
    act(() => result.current.step(1));
    act(() => result.current.step(1));
    act(() => result.current.step(-1));
    expect(result.current.povIndex).toBe(6);
  });

  it('explains why a PiP was not added', () => {
    const { result, notify } = setup({ pov: 1, pips: [2, 3], camera: 'drone', maxPips: 2 });
    act(() => result.current.addPip(2));
    expect(notify).toHaveBeenLastCalledWith('AS-003 はもう小窓にあります');
    act(() => result.current.addPip(1));
    expect(notify).toHaveBeenLastCalledWith('AS-002 はメインの視点で表示しています');
    act(() => result.current.addPip(8));
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('2 つまで'));
    act(() => result.current.removePip(2));
    act(() => result.current.addPip(8));
    expect(result.current.pips).toEqual([3, 8]);
  });

  it('tells the viewer when the URL names no such drone', () => {
    const { notify } = setup({ invalidPov: 'AS-999' });
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('AS-999'));
  });
});
