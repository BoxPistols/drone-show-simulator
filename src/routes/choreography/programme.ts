import { FORMATIONS } from '~/lib/formations';
import { parseColor } from '~/lib/glowSprite';
import { normalizeShow } from '~/lib/showSchema';
import {
  EASING_NAMES,
  THEME_PALETTE_KEYS,
  type EasingName,
  type EditableFormation,
  type ThemePaletteKey,
} from '~/types/formations';
import { clamp, DEFAULT_BPM, LIMITS, MAX_DUR_S, MAX_FORMATIONS, within } from './limits';
import { initialFormations, makeEditable, makeUid, type Programme } from './store';

/**
 * 振付の保存と読み戻し（画面に依存しない）。
 * 保存・プリセット・ファイルのどれから来た物も readProgramme() で確かめ、範囲の外の値や知らない値を直してから使う。
 */

export const PROGRAMME_KEY = 'astra-flock-programme';
export const PRESETS_KEY = 'astra-flock-presets';

export interface Preset {
  savedAt: number;
  formations: EditableFormation[];
  /** 以前に保存したプリセットには無い */
  bpm?: number;
}

export type ReadResult =
  | { ok: true; programme: Programme; audioName: string | null; notes: string[] }
  | { ok: false; error: string };

/** 名前と説明の長さの上限（文字）。壊れたファイルの長い文字列で画面が崩れないように */
const MAX_NAME = 24;
const MAX_DESC = 200;

function isEasing(v: string): v is EasingName {
  return (EASING_NAMES as readonly string[]).includes(v);
}

/** 色の割り当て。null は「演目の色」で、'formation' と書いてあっても、知らない名前でも同じに扱う */
function toPalette(v: string | null): ThemePaletteKey | null {
  return THEME_PALETTE_KEYS.find((k) => k === v) ?? null;
}

/** 範囲の外の値・知らない曲線や色を、使える値に直す。形そのものは normalizeShow が確かめている */
function repair(f: EditableFormation): EditableFormation {
  const base = FORMATIONS.find((b) => b.id === f.typeId) ?? FORMATIONS[0]!;
  const fresh = makeEditable(base, makeUid('saved'));
  return {
    ...fresh,
    id: f.id.slice(0, MAX_NAME),
    jp: f.jp.trim().slice(0, MAX_NAME) || fresh.jp,
    en: f.en.trim().slice(0, MAX_NAME) || fresh.en,
    desc: f.desc.slice(0, MAX_DESC),
    // つまみの上限（120 秒）より長い演目も、書いてある長さのまま読む
    dur: clamp(f.dur, LIMITS.dur.min, MAX_DUR_S),
    color: parseColor(f.color) ? f.color.trim() : fresh.color,
    drones: within('drones', f.drones) ?? fresh.drones,
    altitude: within('altitude', f.altitude) ?? fresh.altitude,
    spread: within('spread', f.spread) ?? fresh.spread,
    speed: within('speed', f.speed) ?? fresh.speed,
    easing: isEasing(f.easing) ? f.easing : fresh.easing,
    paletteOverride: toPalette(f.paletteOverride),
  };
}

/** 保存・プリセット・ファイルの中身を読む。BPM が書かれていなければ bpm を使う */
export function readProgramme(data: unknown, bpm: number = DEFAULT_BPM): ReadResult {
  if (data === null || data === undefined) return { ok: false, error: '中身が空です' };
  try {
    const res = normalizeShow(data);
    if (!res.ok || !res.formations) return { ok: false, error: res.error ?? '中身を読めません' };
    const notes: string[] = [];
    if (res.fallbackCount) {
      notes.push(`知らない形 ${String(res.fallbackCount)} 件は球体に置き換えました`);
    }
    if (res.formations.length > MAX_FORMATIONS) {
      notes.push(`${String(MAX_FORMATIONS + 1)} 件目からは読み込んでいません`);
    }
    return {
      ok: true,
      programme: {
        formations: res.formations.slice(0, MAX_FORMATIONS).map(repair),
        bpm: within('bpm', res.bpm) ?? bpm,
      },
      audioName: res.audio?.name ?? null,
      notes,
    };
  } catch (err) {
    // normalizeShow は、演目に id が無いとき例外を投げる
    return { ok: false, error: err instanceof Error ? err.message : '中身を読めません' };
  }
}

/** 中身が同じかを比べるための文字列。React の key に使う _uid は読み込むたびに変わるので除く */
export function programmeText(p: Programme): string {
  return JSON.stringify([p.bpm, p.formations], (key, v: unknown) =>
    key === '_uid' ? undefined : v
  );
}

export function defaultProgramme(): Programme {
  return { formations: initialFormations(), bpm: DEFAULT_BPM };
}

export interface Loaded {
  programme: Programme;
  /** none = まだ保存していない、loaded = 保存を読めた、broken = 保存が壊れていたので既定に戻した */
  status: 'none' | 'loaded' | 'broken';
}

/** 前に保存した振付。以前の形（演目の配列だけ）も読む。読めなければ既定の 9 演目 */
export function loadProgramme(storage: Pick<Storage, 'getItem'> | null): Loaded {
  let raw: string | null = null;
  try {
    raw = storage?.getItem(PROGRAMME_KEY) ?? null;
  } catch {
    /* 保存領域を使えない設定。既定で始める */
  }
  if (raw === null) return { programme: defaultProgramme(), status: 'none' };
  try {
    const res = readProgramme(JSON.parse(raw) as unknown);
    if (res.ok) return { programme: res.programme, status: 'loaded' };
  } catch {
    /* JSON として読めない */
  }
  return { programme: defaultProgramme(), status: 'broken' };
}

/** このブラウザに保存する。容量切れやプライベートモードで書けなければ false */
export function saveProgramme(storage: Pick<Storage, 'setItem'> | null, p: Programme): boolean {
  if (!storage) return false;
  try {
    storage.setItem(
      PROGRAMME_KEY,
      JSON.stringify({
        schema: 'astra-flock-show/1',
        savedAt: Date.now(),
        meta: { bpm: p.bpm },
        formations: p.formations,
      })
    );
    return true;
  } catch {
    return false;
  }
}

/** localStorage。触るだけで例外になる設定があるので、取り出す所も包む */
export function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 保存済みのプリセット。演目の並びを持たない物は除く。演目の中身は、読み込むときに readProgramme() で確かめる */
export function loadPresets(storage: Pick<Storage, 'getItem'> | null): Record<string, Preset> {
  let data: unknown;
  try {
    data = JSON.parse(storage?.getItem(PRESETS_KEY) ?? '{}');
  } catch {
    return {};
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return {};
  const out: Record<string, Preset> = {};
  for (const [name, p] of Object.entries(data as Record<string, unknown>)) {
    if (typeof p !== 'object' || p === null) continue;
    const { savedAt, formations, bpm } = p as Partial<Preset>;
    if (!Array.isArray(formations) || formations.length === 0) continue;
    out[name] = {
      savedAt: typeof savedAt === 'number' && Number.isFinite(savedAt) ? savedAt : 0,
      formations,
      ...(typeof bpm === 'number' ? { bpm } : {}),
    };
  }
  return out;
}

export function savePresets(
  storage: Pick<Storage, 'setItem'> | null,
  presets: Readonly<Record<string, Preset>>
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PRESETS_KEY, JSON.stringify(presets));
    return true;
  } catch {
    return false;
  }
}
