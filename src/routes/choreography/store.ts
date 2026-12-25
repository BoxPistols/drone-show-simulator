import type { EditableFormation, FormationId } from '~/types/formations';
import { FORMATIONS } from '~/lib/formations';
import { clamp, DEFAULT_BPM, LIMITS, MAX_DUR_S } from './limits';

/** 元に戻せる回数 */
export const HISTORY_LIMIT = 50;

/** 形の定義から、編集できる演目を作る（最初の 9 演目と「追加」で使う） */
export function makeEditable(
  base: { id: FormationId; jp: string; en: string; desc: string; dur: number; color: string },
  uid: string
): EditableFormation {
  return {
    id: base.id,
    typeId: base.id,
    _uid: uid,
    jp: base.jp,
    en: base.en,
    desc: base.desc,
    dur: base.dur,
    color: base.color,
    drones: 660,
    altitude: 60,
    spread: 55,
    speed: 1.0,
    easing: 'Ease-both',
    paletteOverride: null,
  };
}

export function makeUid(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${rand}`;
}

export function initialFormations(): EditableFormation[] {
  return FORMATIONS.map((f, i) => makeEditable(f, `init-${String(i)}-${f.id}`));
}

/** 保存と「元に戻す」の対象になる中身 */
export interface Programme {
  formations: EditableFormation[];
  /** 曲の速さ（1 分あたりの拍） */
  bpm: number;
}

export interface ChoreographyState extends Programme {
  past: Programme[];
  future: Programme[];
}

export function initialState(): ChoreographyState {
  return { formations: initialFormations(), bpm: DEFAULT_BPM, past: [], future: [] };
}

/**
 * record を付けた変更だけ、直前の状態を「元に戻す」に積む。
 * つまみを動かしている間は毎回積まず、動かし始めの 1 回だけ付ける
 */
export type ChoreoAction =
  | { type: 'replace'; formations: EditableFormation[]; bpm?: number }
  | { type: 'patch'; index: number; patch: Partial<EditableFormation>; record?: boolean }
  | { type: 'move'; index: number; dir: -1 | 1 }
  | { type: 'insertAfter'; index: number; formation: EditableFormation }
  | { type: 'duplicate'; index: number; uid: string }
  | { type: 'delete'; index: number }
  /** つまみで選べる上限（120 秒）は、動かし始めの長さで変わるので、呼ぶ側が longestDur() で決める */
  | { type: 'setDur'; index: number; dur: number; record?: boolean }
  | { type: 'setBpm'; bpm: number; record?: boolean }
  | { type: 'undo' }
  | { type: 'redo' };

const snapshot = ({ formations, bpm }: Programme): Programme => ({ formations, bpm });

function pushHistory(state: ChoreographyState): Pick<ChoreographyState, 'past' | 'future'> {
  return { past: [...state.past, snapshot(state)].slice(-HISTORY_LIMIT), future: [] };
}

export function reducer(state: ChoreographyState, action: ChoreoAction): ChoreographyState {
  switch (action.type) {
    case 'replace': {
      return {
        formations: action.formations,
        bpm: action.bpm ?? state.bpm,
        ...pushHistory(state),
      };
    }
    case 'patch': {
      return {
        ...state,
        ...(action.record ? pushHistory(state) : {}),
        formations: state.formations.map((f, i) =>
          i === action.index ? { ...f, ...action.patch } : f
        ),
      };
    }
    case 'setDur': {
      return {
        ...state,
        ...(action.record ? pushHistory(state) : {}),
        formations: state.formations.map((f, i) =>
          i === action.index ? { ...f, dur: clamp(action.dur, LIMITS.dur.min, MAX_DUR_S) } : f
        ),
      };
    }
    case 'setBpm': {
      return { ...state, ...(action.record ? pushHistory(state) : {}), bpm: action.bpm };
    }
    case 'move': {
      const to = action.index + action.dir;
      if (to < 0 || to >= state.formations.length) return state;
      const next = [...state.formations];
      [next[action.index], next[to]] = [next[to]!, next[action.index]!];
      return { ...state, formations: next, ...pushHistory(state) };
    }
    case 'insertAfter': {
      const next = [...state.formations];
      next.splice(action.index + 1, 0, action.formation);
      return { ...state, formations: next, ...pushHistory(state) };
    }
    case 'duplicate': {
      const cur = state.formations[action.index];
      if (!cur) return state;
      const dup: EditableFormation = { ...cur, _uid: action.uid };
      const next = [...state.formations];
      next.splice(action.index + 1, 0, dup);
      return { ...state, formations: next, ...pushHistory(state) };
    }
    case 'delete': {
      if (state.formations.length <= 1) return state;
      const next = state.formations.filter((_, i) => i !== action.index);
      return { ...state, formations: next, ...pushHistory(state) };
    }
    case 'undo': {
      const prev = state.past[state.past.length - 1];
      if (!prev) return state;
      return {
        ...prev,
        past: state.past.slice(0, -1),
        future: [snapshot(state), ...state.future].slice(0, HISTORY_LIMIT),
      };
    }
    case 'redo': {
      const next = state.future[0];
      if (!next) return state;
      return {
        ...next,
        past: [...state.past, snapshot(state)].slice(-HISTORY_LIMIT),
        future: state.future.slice(1),
      };
    }
  }
}

/** 演目ごとの開始時刻（秒） */
export function startTimes(formations: readonly EditableFormation[]): number[] {
  let cum = 0;
  return formations.map((f) => {
    const s = cum;
    cum += f.dur;
    return s;
  });
}

export function totalDuration(formations: readonly EditableFormation[]): number {
  return formations.reduce((s, f) => s + f.dur, 0);
}
