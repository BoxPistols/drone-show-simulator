import type { PaletteKey, SkyKey } from '~/types/formations';
import { PALETTE_KEYS, SKY_KEYS } from '~/types/formations';
import {
  CAMERA_MODES,
  type CameraMode,
  DEFAULT_PREFS,
  type ShowPrefs,
  type SpeedStep,
  type ToggleKey,
} from './types';
import { isSpeedStep } from './utils';

export type PrefAction =
  | { type: 'palette'; value: PaletteKey }
  | { type: 'sky'; value: SkyKey }
  | { type: 'toggle'; key: ToggleKey }
  | { type: 'set'; key: ToggleKey; value: boolean }
  | { type: 'droneSize'; value: number }
  | { type: 'speed'; value: SpeedStep }
  | { type: 'camera'; value: CameraMode }
  | { type: 'volume'; value: number };

export function prefsReducer(state: ShowPrefs, action: PrefAction): ShowPrefs {
  switch (action.type) {
    case 'palette':
      return { ...state, palette: action.value };
    case 'sky':
      return { ...state, sky: action.value };
    case 'toggle':
      return { ...state, [action.key]: !state[action.key] };
    case 'set':
      return state[action.key] === action.value ? state : { ...state, [action.key]: action.value };
    case 'droneSize':
      return { ...state, droneSize: Math.max(0.5, Math.min(2.5, action.value)) };
    case 'speed':
      return { ...state, speed: action.value };
    case 'camera':
      return state.camera === action.value ? state : { ...state, camera: action.value };
    case 'volume': {
      const v = Number.isFinite(action.value)
        ? Math.max(0, Math.min(1, action.value))
        : state.volume;
      return v === state.volume ? state : { ...state, volume: v };
    }
  }
}

function optional<T>(v: unknown, check: (x: unknown) => x is T): boolean {
  return v === undefined || check(v);
}
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const isUnit = (x: unknown): x is number => typeof x === 'number' && x >= 0 && x <= 1;
const isCamera = (x: unknown): x is CameraMode =>
  typeof x === 'string' && (CAMERA_MODES as readonly string[]).includes(x);

/** 保存済み設定の検証。あとから増えた項目（lite, wire, music, volume, camera）は無くても通し、既定値で補う */
export function isPrefs(v: unknown): v is ShowPrefs {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Partial<ShowPrefs>;
  return (
    typeof p.palette === 'string' &&
    (PALETTE_KEYS as readonly string[]).includes(p.palette) &&
    typeof p.sky === 'string' &&
    (SKY_KEYS as readonly string[]).includes(p.sky) &&
    typeof p.trails === 'boolean' &&
    typeof p.rotate === 'boolean' &&
    typeof p.glow === 'boolean' &&
    optional(p.lite, isBool) &&
    optional(p.wire, isBool) &&
    optional(p.music, isBool) &&
    optional(p.volume, isUnit) &&
    optional(p.camera, isCamera) &&
    typeof p.droneSize === 'number' &&
    typeof p.speed === 'number' &&
    isSpeedStep(p.speed)
  );
}

/** 保存の形の版。「演目の色」を足したときに 2 とした */
export const PREFS_VERSION = 2;
/** 保存する形。版の番号が無いものは、「演目の色」が無かったころの保存 */
export type SavedPrefs = ShowPrefs & { v?: number };

/**
 * 保存値に既定値を重ね、足りない項目を補う。
 * 以前は、開いただけで既定の色 aurora が保存されていた。自分で選んだものと見分けられないので、
 * 版の番号が無い aurora は、いまの既定の「演目の色」に読み替える（ほかの色は、選んだものなので残す）
 */
export function withDefaults({ v, ...p }: Partial<SavedPrefs>): ShowPrefs {
  const untouched = v === undefined && p.palette === 'aurora';
  return { ...DEFAULT_PREFS, ...p, ...(untouched ? { palette: DEFAULT_PREFS.palette } : {}) };
}
