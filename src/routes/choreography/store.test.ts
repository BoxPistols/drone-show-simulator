import { describe, expect, it } from 'vitest';
import {
  HISTORY_LIMIT,
  initialState,
  makeEditable,
  reducer,
  startTimes,
  totalDuration,
  type ChoreographyState,
} from './store';

const baseFormation = makeEditable(
  { id: 'sphere', jp: '球体', en: 'Sphere', desc: '', dur: 30, color: '#000' },
  'test-1'
);

function withFresh(): ChoreographyState {
  return {
    formations: [
      makeEditable({ id: 'sphere', jp: 'a', en: 'A', desc: '', dur: 10, color: '#000' }, 'a'),
      makeEditable({ id: 'helix', jp: 'b', en: 'B', desc: '', dur: 20, color: '#000' }, 'b'),
      makeEditable({ id: 'torus', jp: 'c', en: 'C', desc: '', dur: 30, color: '#000' }, 'c'),
    ],
    bpm: 120,
    past: [],
    future: [],
  };
}

describe('choreography store / reducer', () => {
  it('initialState seeds 9 formations', () => {
    expect(initialState().formations).toHaveLength(9);
  });

  it('patch updates a single formation without touching history', () => {
    const state = withFresh();
    const next = reducer(state, { type: 'patch', index: 1, patch: { dur: 99 } });
    expect(next.formations[1]?.dur).toBe(99);
    expect(next.past).toHaveLength(0);
  });

  it('setDur clamps to a minimum of 5 seconds', () => {
    const state = withFresh();
    const next = reducer(state, { type: 'setDur', index: 0, dur: -3 });
    expect(next.formations[0]?.dur).toBe(5);
  });

  it('setDur は、ファイルから読んだ長い演目の長さも受け付け、1 時間で止める', () => {
    // つまみの上限（120 秒）は、つまみの側で決める（Timeline.test.tsx と Inspector.test.tsx）
    const to = (dur: number) =>
      reducer(withFresh(), { type: 'setDur', index: 0, dur }).formations[0]?.dur;
    expect(to(187.5)).toBe(187.5);
    expect(to(1e9)).toBe(3600);
  });

  it('record を付けた変更だけを「元に戻す」に積む（つまみを動かす間の 1 回目）', () => {
    let s = withFresh();
    s = reducer(s, { type: 'patch', index: 0, patch: { altitude: 70 }, record: true });
    s = reducer(s, { type: 'patch', index: 0, patch: { altitude: 80 } });
    s = reducer(s, { type: 'patch', index: 0, patch: { altitude: 90 }, record: false });
    expect(s.past).toHaveLength(1);
    expect(reducer(s, { type: 'undo' }).formations[0]?.altitude).toBe(60);
    s = reducer(s, { type: 'setDur', index: 0, dur: 25, record: true });
    expect(s.past).toHaveLength(2);
  });

  it('BPM も演目と一緒に元へ戻る', () => {
    let s = withFresh();
    s = reducer(s, { type: 'setBpm', bpm: 90, record: true });
    s = reducer(s, { type: 'replace', formations: [baseFormation], bpm: 140 });
    expect(s.bpm).toBe(140);
    s = reducer(s, { type: 'undo' });
    expect([s.bpm, s.formations.length]).toEqual([90, 3]);
    s = reducer(s, { type: 'undo' });
    expect(s.bpm).toBe(120);
    expect(reducer(s, { type: 'redo' }).bpm).toBe(90);
  });

  it('move swaps adjacent formations and snapshots history', () => {
    const state = withFresh();
    const next = reducer(state, { type: 'move', index: 0, dir: 1 });
    expect(next.formations[0]?._uid).toBe('b');
    expect(next.formations[1]?._uid).toBe('a');
    expect(next.past).toHaveLength(1);
  });

  it('move is a no-op at boundaries', () => {
    const state = withFresh();
    expect(reducer(state, { type: 'move', index: 0, dir: -1 })).toBe(state);
    expect(reducer(state, { type: 'move', index: 2, dir: 1 })).toBe(state);
  });

  it('insertAfter places the new formation immediately after the index', () => {
    const state = withFresh();
    const inserted = makeEditable(
      { id: 'wave', jp: '波', en: 'Wave', desc: '', dur: 12, color: '#000' },
      'new-1'
    );
    const next = reducer(state, { type: 'insertAfter', index: 0, formation: inserted });
    expect(next.formations).toHaveLength(4);
    expect(next.formations[1]?._uid).toBe('new-1');
  });

  it('duplicate copies the selected formation with a fresh uid', () => {
    const state = withFresh();
    const next = reducer(state, { type: 'duplicate', index: 1, uid: 'dup-1' });
    expect(next.formations).toHaveLength(4);
    expect(next.formations[2]?._uid).toBe('dup-1');
    expect(next.formations[2]?.jp).toBe(state.formations[1]?.jp);
  });

  it('delete refuses when only one formation remains', () => {
    const single: ChoreographyState = {
      formations: [baseFormation],
      bpm: 120,
      past: [],
      future: [],
    };
    expect(reducer(single, { type: 'delete', index: 0 })).toBe(single);
  });

  it('replace pushes the previous list onto past', () => {
    const state = withFresh();
    const next = reducer(state, { type: 'replace', formations: [baseFormation] });
    expect(next.formations).toHaveLength(1);
    expect(next.past).toHaveLength(1);
    expect(next.future).toHaveLength(0);
  });

  it('undo restores the previous formations and pushes future', () => {
    const state = withFresh();
    const moved = reducer(state, { type: 'move', index: 0, dir: 1 });
    const undone = reducer(moved, { type: 'undo' });
    expect(undone.formations.map((f) => f._uid)).toEqual(['a', 'b', 'c']);
    expect(undone.future).toHaveLength(1);
    expect(undone.past).toHaveLength(0);
  });

  it('redo replays a previously-undone change', () => {
    const state = withFresh();
    const moved = reducer(state, { type: 'move', index: 0, dir: 1 });
    const undone = reducer(moved, { type: 'undo' });
    const redone = reducer(undone, { type: 'redo' });
    expect(redone.formations.map((f) => f._uid)).toEqual(['b', 'a', 'c']);
  });

  it('history is capped at HISTORY_LIMIT entries', () => {
    let s = withFresh();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) {
      s = reducer(s, { type: 'replace', formations: s.formations });
    }
    expect(s.past.length).toBe(HISTORY_LIMIT);
  });
});

describe('startTimes / totalDuration', () => {
  it('startTimes is cumulative starting at 0', () => {
    const fs = withFresh().formations;
    expect(startTimes(fs)).toEqual([0, 10, 30]);
  });
  it('totalDuration sums durations', () => {
    expect(totalDuration(withFresh().formations)).toBe(60);
  });
});
