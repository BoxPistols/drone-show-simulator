/**
 * 演目・配色・空・機体数の定義。アプリの全ページと、紹介動画（video/）、書き出しがここを読む。
 *
 * 座標は shapes.ts の形から作り、機体どうしを MIN_SEPARATION_M 以上離す（formations.test.ts で確かめる）。
 * three は読み込まない（three を使うのは観賞ページだけ）。
 */
import type {
  BaseFormation,
  ComputedFormation,
  FleetSnapshot,
  FormationId,
  Palette,
  PaletteKey,
  Sky,
  SkyKey,
  ThemePaletteKey,
} from '~/types/formations';
import { buildRamp, sampleRamp } from './colorRamp';
import { motionClock, poseAt } from './formationMotion';
import { formationTint } from './formationTint';
import { matchTo, permute } from './matching';
import {
  fBear,
  fCube,
  fDoubleHelix,
  fGalaxy,
  fHeart,
  fHelix,
  fSphere,
  fTorus,
  fWave,
} from './shapes';

export const DRONE_COUNT = 660;

const SHAPE_FNS: Record<FormationId, (n: number) => Float32Array> = {
  sphere: fSphere,
  helix: fHelix,
  torus: fTorus,
  wave: fWave,
  bear: fBear,
  dna: fDoubleHelix,
  cube: fCube,
  heart: fHeart,
  galaxy: fGalaxy,
};

const FORMATION_DEFS: readonly BaseFormation[] = [
  {
    id: 'sphere',
    jp: '球体',
    en: 'Sphere of Stars',
    desc: '660機のドローンが均等に配置され、完全な球体を描く。最もシンプルで、最も幾何学的な形。',
    dur: 42,
    color: '#6ed3e6',
  },
  {
    id: 'helix',
    jp: '単螺旋',
    en: 'Ascending Helix',
    desc: '螺旋状に昇り、観客の視線を天へ導く。東京湾の夜空に立ち上がる一本の光の柱。',
    dur: 38,
    color: '#d429e0',
  },
  {
    id: 'torus',
    jp: '円環',
    en: 'Torus Ring',
    desc: 'ドーナツの表面に沿って機体を並べた環。観客席から輪の内側が見えるよう、手前を高く傾けて回る。',
    dur: 36,
    color: '#ffb347',
  },
  {
    id: 'wave',
    jp: '波紋',
    en: 'Ripple Grid',
    desc: '均等な格子の上を、サインとコサインで定義された波が、中心から外へゆるやかに伝わる。',
    dur: 44,
    color: '#31a9c7',
  },
  {
    id: 'bear',
    jp: '熊',
    en: 'Bear Silhouette',
    desc: '中盤のひと息。クマの顔のクローズアップ。頭 + 丸い耳 + 離れた目 + マズル。観客との視線交換。',
    dur: 54,
    color: '#d4915c',
  },
  {
    id: 'dna',
    jp: '二重螺旋',
    en: 'Double Helix',
    desc: '二本の螺旋が絡み合う、生命の構造。22機ごとに配されたラングが結合を表現する。',
    dur: 40,
    color: '#98ff9e',
  },
  {
    id: 'cube',
    jp: '立方体',
    en: 'Wireframe Cube',
    desc: '12本のエッジ上に55機ずつ配置。辺と頂点だけで、立方体の輪郭を空中に描く。',
    dur: 34,
    color: '#ff69b4',
  },
  {
    id: 'heart',
    jp: '心臓',
    en: 'Pulse of Love',
    desc: 'パラメトリック方程式の輪郭を三重に重ねた心臓形。フィナーレ前の、観客への静かな挨拶。',
    dur: 32,
    color: '#ff6b7a',
  },
  {
    id: 'galaxy',
    jp: '銀河',
    en: 'Spiral Galaxy',
    desc: '最終演目。四本腕の渦巻銀河。660 個の恒星が夜空いっぱいに旋回し、閉幕を飾る。',
    dur: 48,
    color: '#c5b3ff',
  },
] as const;

/** 求めてある座標。演目の順に、前から埋まる */
const targetsMade: Float32Array[] = [];

/**
 * index 番の演目の座標。i 番の機体が、前の演目の終わりの位置から近い所へ飛ぶように、点の並びを演目の順に決めていく。
 * 9 演目ぶんをまとめて求めると 0.1〜0.3 秒かかる（GPU の無い環境での値）ので、使う演目までを、初めて使うときに
 * 1 回だけ計算する（座標を使わないページでは計算しない）
 */
function targetsOf(index: number): Float32Array {
  while (targetsMade.length <= index) {
    const i = targetsMade.length;
    const shape = SHAPE_FNS[FORMATION_DEFS[i]!.id](DRONE_COUNT);
    const prev = FORMATION_DEFS[i - 1];
    if (!prev) {
      targetsMade.push(shape);
      continue;
    }
    const end = new Float32Array(DRONE_COUNT * 3);
    poseAt(prev.id, targetsMade[i - 1]!, motionClock(prev.dur, prev.dur), end);
    targetsMade.push(permute(shape, matchTo(end, shape)));
  }
  return targetsMade[index]!;
}

function buildFormations(): readonly ComputedFormation[] {
  let cumulative = 0;
  return FORMATION_DEFS.map((def, i) => {
    const start = cumulative;
    cumulative += def.dur;
    return Object.freeze({
      ...def,
      get targets() {
        return targetsOf(i);
      },
      start,
    });
  });
}

export const FORMATIONS: readonly ComputedFormation[] = buildFormations();

export const TOTAL_TIME: number = FORMATIONS.reduce((s, f) => s + f.dur, 0);

/** 配色の一覧。colors は選択肢の見本に出す 4 色で、機体への割り当ては formationColors() が決める */
export const PALETTES: Readonly<Record<PaletteKey, Palette>> = Object.freeze({
  // 見本は、球体・熊・心臓・銀河の色
  formation: {
    name: 'Formation',
    jp: '演目の色',
    colors: ['#6ed3e6', '#d4915c', '#ff6b7a', '#c5b3ff'],
  },
  aurora: { name: 'Aurora', jp: '極光', colors: ['#31a9c7', '#d429e0', '#98ff9e', '#ffe58a'] },
  sakura: { name: 'Sakura', jp: '桜', colors: ['#ffb7c5', '#ff69b4', '#ffffff', '#e8c4ff'] },
  ember: { name: 'Ember', jp: '炎', colors: ['#ff6b35', '#ffb347', '#ffe58a', '#d429e0'] },
  mono: { name: 'Mono', jp: '白', colors: ['#ffffff', '#f0f8ff', '#cfe7ff', '#ffe58a'] },
  flock: { name: 'Flock', jp: '星群', colors: ['#31a9c7', '#5b21b6', '#ff69b4', '#ffffff'] },
});

/** 色の並び 3 本。主（形の大部分）・副（二重螺旋の片方の帯や熊の鼻）・差し色（ラングや熊の目） */
type RampHexes = readonly [
  main: readonly string[],
  sub: readonly string[],
  accent: readonly string[],
];

const WHITE = ['#ffffff', '#ffffff'] as const;

/** 演目の色。どれも代表の 1 色（FORMATION_DEFS の color）を中ほどに置き、暗い側から明るい側へ並べる（見た目） */
const FORMATION_RAMPS: Readonly<Record<FormationId, RampHexes>> = {
  sphere: [['#2563ff', '#6ed3e6', '#f2fdff'], WHITE, WHITE],
  helix: [['#5b3bff', '#d429e0', '#ffc6ee'], WHITE, WHITE],
  torus: [['#ff5a1f', '#ffb347', '#fff3cf'], WHITE, WHITE],
  wave: [['#1b5fe0', '#31a9c7', '#c9ffe4'], WHITE, WHITE],
  bear: [
    ['#b5601f', '#d4915c', '#ffc98f'],
    ['#ff9a6b', '#ff6f61'],
    ['#ffe3c2', '#ffffff'],
  ],
  dna: [
    ['#12c98a', '#98ff9e'],
    ['#2f7bff', '#7fd8ff'],
    ['#f4ffe9', '#f4ffe9'],
  ],
  cube: [['#6a5cff', '#ff69b4', '#ffd6ea'], WHITE, WHITE],
  heart: [['#ff2d55', '#ff6b7a', '#ffc9cd'], WHITE, WHITE],
  galaxy: [['#fff0cc', '#c5b3ff', '#4f74ff'], WHITE, WHITE],
};

/** テーマの配色の並べ方。PALETTES の colors の番号で書く。隣り合う色が混ざっても濁らない順にする */
const THEME_ORDER: Readonly<
  Record<
    ThemePaletteKey,
    { main: readonly number[]; sub: readonly number[]; accent: readonly number[] }
  >
> = {
  aurora: { main: [2, 0, 1], sub: [1, 1], accent: [3, 3] },
  sakura: { main: [1, 0, 2], sub: [1, 3], accent: [2, 2] },
  ember: { main: [0, 1, 2], sub: [3, 0], accent: [2, 2] },
  mono: { main: [2, 1, 0], sub: [3, 3], accent: [0, 0] },
  flock: { main: [1, 0, 3], sub: [2, 2], accent: [3, 3] },
};

const rampCache = new Map<string, readonly Float32Array[]>();

function rampsFor(id: FormationId, palette: PaletteKey): readonly Float32Array[] {
  const key = palette === 'formation' ? id : palette;
  let ramps = rampCache.get(key);
  if (!ramps) {
    if (palette === 'formation') ramps = FORMATION_RAMPS[id].map(buildRamp);
    else {
      const { colors } = PALETTES[palette];
      const { main, sub, accent } = THEME_ORDER[palette];
      ramps = [main, sub, accent].map((order) => buildRamp(order.map((k) => colors[k]!)));
    }
    rampCache.set(key, ramps);
  }
  return ramps;
}

/**
 * 演目 index の機体の色を out（機体数×3）に書く。値は線形の RGB（0..1）。
 * 画面の色（CSS の色や 2D canvas）に使うときは、colorRamp.ts の linearToSrgb で直す。
 *
 * @param palette 'formation' なら演目ごとの色、ほかはテーマの配色
 * @param t 形の動きの進み（秒）。波紋だけが、波と一緒に色を動かすために使う
 */
export function formationColors(
  index: number,
  palette: PaletteKey,
  out: Float32Array,
  t = 0
): void {
  const f = FORMATIONS[index];
  if (!f) return;
  const { id, targets } = f;
  const ramps = rampsFor(id, palette);
  const n = Math.min(out.length, targets.length);
  for (let o = 0; o + 2 < n; o += 3) {
    const [ramp, u, level] = formationTint(id, targets[o]!, targets[o + 1]!, targets[o + 2]!, t);
    sampleRamp(ramps[ramp]!, u, out, o);
    out[o] = out[o]! * level;
    out[o + 1] = out[o + 1]! * level;
    out[o + 2] = out[o + 2]! * level;
  }
}

/**
 * 空の一覧。bg は、舞台ができるまで（と、WebGL が使えないとき）に見せる空の色で、
 * 画面の上端・中ほど・水平線の順。舞台の空（scene/sky.ts）を既定の視点で見た色に合わせる（sky.test.ts で確かめる）
 */
export const SKIES: Readonly<Record<SkyKey, Sky>> = Object.freeze({
  night: { name: 'Night', jp: '夜', bg: ['#0d101b', '#191a20', '#302b2b'] },
  twilight: { name: 'Twilight', jp: '黄昏', bg: ['#242a46', '#4a3c4b', '#734a3a'] },
  dawn: { name: 'Dawn', jp: '夜明け', bg: ['#323e5c', '#5f5565', '#7e5a4e'] },
});

/** 機体の状態ごとの数。合計は DRONE_COUNT。lib/fleet.ts が、この数のとおりに機体を割り当てる */
export const FLEET: FleetSnapshot = Object.freeze({
  total: 660,
  active: 600,
  charging: 32,
  standby: 18,
  maint: 10,
});

export function findFormation(id: string): ComputedFormation | undefined {
  return FORMATIONS.find((f) => f.id === id);
}

export function isFormationId(value: string): value is FormationId {
  return value in SHAPE_FNS;
}
