export const FORMATION_IDS = [
  'sphere',
  'helix',
  'torus',
  'wave',
  'bear',
  'dna',
  'cube',
  'heart',
  'galaxy',
] as const;

export type FormationId = (typeof FORMATION_IDS)[number];

export const EASING_NAMES = ['Linear', 'Ease-in', 'Ease-out', 'Ease-both', 'Elastic'] as const;
export type EasingName = (typeof EASING_NAMES)[number];

/** テーマの配色。どの演目もこの色で塗る */
export const THEME_PALETTE_KEYS = ['aurora', 'sakura', 'ember', 'mono', 'flock'] as const;
export type ThemePaletteKey = (typeof THEME_PALETTE_KEYS)[number];

/** 配色。'formation' は演目ごとに決めた色（既定）、ほかはテーマの配色 */
export const PALETTE_KEYS = ['formation', ...THEME_PALETTE_KEYS] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];

export const SKY_KEYS = ['night', 'twilight', 'dawn'] as const;
export type SkyKey = (typeof SKY_KEYS)[number];

export interface Palette {
  readonly name: string;
  readonly jp: string;
  readonly colors: readonly [string, string, string, string];
}

export interface Sky {
  readonly name: string;
  readonly jp: string;
  readonly bg: readonly [string, string, string];
}

export interface FleetSnapshot {
  readonly total: number;
  readonly active: number;
  readonly charging: number;
  readonly standby: number;
  readonly maint: number;
  readonly available: number;
  readonly nonFlyable: number;
  readonly reservable: number;
}

export interface BaseFormation {
  readonly id: FormationId;
  readonly jp: string;
  readonly en: string;
  readonly desc: string;
  readonly dur: number;
  /** 画面の見本や帯に使う、演目を代表する 1 色。機体の色の割り当ては formationColors() */
  readonly color: string;
}

export interface ComputedFormation extends BaseFormation {
  readonly targets: Float32Array;
  readonly start: number;
}

/**
 * Per-instance editable formation in the choreography editor.
 * `id` may collide after duplication — `_uid` is the React key,
 * `typeId` references the underlying shape function in `FORMATIONS`.
 */
export interface EditableFormation {
  id: string;
  typeId: FormationId;
  _uid: string;
  jp: string;
  en: string;
  desc: string;
  dur: number;
  color: string;
  drones: number;
  altitude: number;
  spread: number;
  speed: number;
  easing: EasingName;
  paletteOverride: PaletteKey | null;
}
