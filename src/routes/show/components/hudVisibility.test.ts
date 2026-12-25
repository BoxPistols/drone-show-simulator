import { describe, expect, it } from 'vitest';
import { hudReducer, type HudEvent, type HudMode } from './hudVisibility';

const run = (from: HudMode, ...events: HudEvent[]) => events.reduce(hudReducer, from);

describe('hudReducer', () => {
  it('hides after a quiet period and comes back on any activity', () => {
    expect(run('shown', 'timeout')).toBe('idle');
    expect(run('shown', 'timeout', 'activity')).toBe('shown');
  });

  it('stays hidden while the mouse moves when the viewer hid it on purpose', () => {
    expect(run('shown', 'toggle')).toBe('off');
    expect(run('shown', 'toggle', 'activity')).toBe('off');
    expect(run('shown', 'toggle', 'timeout')).toBe('off');
    expect(run('shown', 'toggle', 'toggle')).toBe('shown');
  });

  it('the toggle key shows the controls when they had faded out by themselves', () => {
    expect(run('idle', 'toggle')).toBe('shown');
  });

  it('keyboard focus, dialogs and a tap always bring the controls back', () => {
    expect(run('off', 'reveal')).toBe('shown');
    expect(run('idle', 'reveal')).toBe('shown');
  });
});
