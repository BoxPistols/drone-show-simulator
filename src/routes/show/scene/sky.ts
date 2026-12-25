import type { SkyKey } from '~/types/formations';

/**
 * 空の色の計算（three に依存しない）。方位と仰角ごとの明るさを小さな表に焼き、空・海の映り込み・街のかすみが
 * 同じ表を読む。場面のどこでも空の色が食い違わないようにするため。
 *
 * 方位は -z（街の正面）を 0 度、+x の側を正とする。明るさは線形の RGB で、機体の光の芯を 1 とした割合
 */

export type Rgb = readonly [number, number, number];

/** 表の大きさ。横 = 方位（中央が街の正面）、縦 = 仰角の正弦の平方根（色が大きく変わる地平の近くほど細かい） */
export const SKY_W = 128;
export const SKY_H = 64;

/** 仰角（度）と、その高さの色 */
type Stops = ReadonlyArray<readonly [elevation: number, color: Rgb]>;

interface SkyLook {
  /** 地平の下にいる太陽の方位（度）。夜は null */
  sunAzimuth: number | null;
  /** 太陽の側の、地平から天頂までの色 */
  sunSide: Stops;
  /**
   * 太陽と反対の側（夜は全周）の、地平から天頂までの色。
   * 地平を数度上より明るくして、街の無い沖の側でも海との境が見えるようにする（海は数度上の空を映す）
   */
  farSide: Stops;
  /** 街明かりが低い空に散った色（地平での値） */
  cityGlow: Rgb;
}

/**
 * 空の色。値は見た目で決めた。
 * 薄明の明るさの割合だけは、大気の散乱の式（Hillaire 2020 の係数、太陽 -5 度）で求めた値を下敷きにした：
 * 太陽の側の地平は天頂の約 30 倍明るく、下から赤・橙・藤色・青の順に変わる。画面に収まるよう差を縮めてある。
 * 最も明るい所でも 0.3 前後にとどめ、機体の光（1 以上）が読めるようにする
 */
const LOOKS: Readonly<Record<SkyKey, SkyLook>> = {
  night: {
    sunAzimuth: null,
    sunSide: [],
    farSide: [
      [0, [0.0072, 0.0098, 0.0162]],
      [4, [0.0049, 0.0074, 0.0138]],
      [13, [0.0033, 0.0054, 0.0121]],
      [32, [0.0024, 0.0042, 0.0104]],
      [90, [0.0017, 0.003, 0.0086]],
    ],
    cityGlow: [0.033, 0.0225, 0.0125],
  },
  twilight: {
    sunAzimuth: -36,
    sunSide: [
      [0, [0.27, 0.084, 0.035]],
      [2.5, [0.295, 0.104, 0.047]],
      [6, [0.215, 0.09, 0.069]],
      [11, [0.116, 0.068, 0.094]],
      [17, [0.058, 0.052, 0.1]],
      [27, [0.026, 0.034, 0.084]],
      [45, [0.012, 0.0195, 0.056]],
      [90, [0.0065, 0.011, 0.034]],
    ],
    farSide: [
      [0, [0.0162, 0.0186, 0.035]],
      [5, [0.0145, 0.0157, 0.0332]],
      [11, [0.0165, 0.0158, 0.036]],
      [24, [0.0105, 0.014, 0.0385]],
      [90, [0.0065, 0.011, 0.034]],
    ],
    cityGlow: [0.014, 0.0105, 0.0065],
  },
  dawn: {
    sunAzimuth: 14,
    sunSide: [
      [0, [0.2, 0.087, 0.066]],
      [2.5, [0.24, 0.12, 0.088]],
      [6, [0.2, 0.118, 0.115]],
      [11, [0.128, 0.097, 0.136]],
      [17, [0.074, 0.08, 0.138]],
      [27, [0.037, 0.055, 0.118]],
      [45, [0.018, 0.033, 0.083]],
      [90, [0.0095, 0.018, 0.053]],
    ],
    farSide: [
      [0, [0.0232, 0.0292, 0.0515]],
      [5, [0.0205, 0.0247, 0.0482]],
      [11, [0.0225, 0.025, 0.052]],
      [24, [0.0145, 0.022, 0.0545]],
      [90, [0.0095, 0.018, 0.053]],
    ],
    cityGlow: [0.01, 0.0078, 0.0055],
  },
};

/** 太陽の側の色が左右へ広がる幅（度）。散乱の式の値（約 52 度）より少し狭くして、方角の違いを見せる（見た目） */
const SUN_SPREAD = 46;
/** 街明かりが空へ広がる幅（度）と、上へ薄れる高さ（度）。見た目 */
const GLOW_SPREAD = 50;
const GLOW_LOW = 5.5;
const GLOW_HIGH = 20;

/** 仰角（度）を、色が大きく変わる地平の近くほど細かい目盛りに直す。表の縦の位置と同じ */
const rowOf = (elevation: number) => Math.sqrt(Math.sin((elevation * Math.PI) / 180));

/** 段の境目に、折れ目も行き過ぎも出ない補間（Fritsch-Butland の単調な 3 次曲線） */
function curve(xs: readonly number[], ys: readonly number[]): (x: number) => number {
  const slope = xs.slice(1).map((x, i) => (ys[i + 1]! - ys[i]!) / (x - xs[i]!));
  const tangent = xs.map((_, i) => {
    const [a, b] = [slope[i - 1] ?? slope[i]!, slope[i] ?? slope[i - 1]!];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (x) => {
    let i = 0;
    while (i < xs.length - 2 && x > xs[i + 1]!) i++;
    const w = xs[i + 1]! - xs[i]!;
    const t = Math.max(0, Math.min(1, (x - xs[i]!) / w));
    const [s2, s3] = [t * t, t * t * t];
    return (
      (2 * s3 - 3 * s2 + 1) * ys[i]! +
      (s3 - 2 * s2 + t) * w * tangent[i]! +
      (3 * s2 - 2 * s3) * ys[i + 1]! +
      (s3 - s2) * w * tangent[i + 1]!
    );
  };
}

/** 段の並びを、仰角から色を返す関数にする。明るさは対数でつなぐ（目には比で見えるため） */
function gradient(stops: Stops): (elevation: number) => Rgb {
  if (stops.length === 0) return () => [0, 0, 0];
  const xs = stops.map(([el]) => rowOf(el));
  const [r, g, b] = [0, 1, 2].map((ch) =>
    curve(
      xs,
      stops.map(([, c]) => Math.log(c[ch]!))
    )
  ) as [(x: number) => number, (x: number) => number, (x: number) => number];
  return (elevation) => {
    const x = rowOf(elevation);
    return [Math.exp(r(x)), Math.exp(g(x)), Math.exp(b(x))];
  };
}

const GRADIENTS = Object.fromEntries(
  Object.entries(LOOKS).map(([key, look]) => [
    key,
    { sun: gradient(look.sunSide), far: gradient(look.farSide) },
  ])
) as Record<SkyKey, { sun: (el: number) => Rgb; far: (el: number) => Rgb }>;

/** 方位の差（度）を -180〜180 に直す */
export function wrapDegrees(deg: number): number {
  return ((((deg + 180) % 360) + 360) % 360) - 180;
}

/** 方位（度）・仰角（度、0 以上）の空の明るさ */
export function skyColor(key: SkyKey, azimuth: number, elevation: number): Rgb {
  const look = LOOKS[key];
  const el = Math.max(0, elevation);
  let [r, g, b] = GRADIENTS[key].far(el);
  if (look.sunAzimuth !== null) {
    const away = wrapDegrees(azimuth - look.sunAzimuth) / SUN_SPREAD;
    const w = Math.exp(-away * away);
    const s = GRADIENTS[key].sun(el);
    r += (s[0] - r) * w;
    g += (s[1] - g) * w;
    b += (s[2] - b) * w;
  }
  const side = wrapDegrees(azimuth) / GLOW_SPREAD;
  const glow =
    Math.exp(-side * side) * (0.82 * Math.exp(-el / GLOW_LOW) + 0.18 * Math.exp(-el / GLOW_HIGH));
  return [r + look.cityGlow[0] * glow, g + look.cityGlow[1] * glow, b + look.cityGlow[2] * glow];
}

/** 夜の海の、水の中から返る光（線形の RGB、見た目） */
const DEEP_NIGHT: Rgb = [0.0013, 0.0023, 0.0035];
/** 薄明の海を、夜の何倍まで明るくするか（見た目） */
const DEEP_LIFT = 4;

/** 海面に真上から届く空の光の、全方位の平均（仰角の正弦で重みを付ける） */
function skyOverhead(key: SkyKey): Rgb {
  const sum = [0, 0, 0];
  let total = 0;
  for (let el = 5; el < 90; el += 10) {
    const share = Math.sin((el * Math.PI) / 90); // 2 sin cos：その高さの空の帯の広さ × 海面との余弦
    for (let az = 15; az < 360; az += 30) {
      skyColor(key, az, el).forEach((v, c) => (sum[c]! += v * share));
      total += share;
    }
  }
  return sum.map((v) => v / total) as unknown as Rgb;
}

/** 水の中から返る光。空から届く光に比例して明るくなる（上限は見た目） */
export function deepWater(key: SkyKey): Rgb {
  const night = skyOverhead('night');
  const now = skyOverhead(key);
  return DEEP_NIGHT.map((v, c) => v * Math.min(DEEP_LIFT, now[c]! / night[c]!)) as unknown as Rgb;
}

/** 表の縦の位置（0〜1）と仰角（度）の関係。シェーダーの skyAt()（optics.ts）と対 */
export function elevationAt(v: number): number {
  return (Math.asin(Math.min(1, v * v)) * 180) / Math.PI;
}

/** 空の表。RGBA の並びで、A は使わない（1） */
export function bakeSky(key: SkyKey): Float32Array {
  const out = new Float32Array(SKY_W * SKY_H * 4);
  for (let y = 0; y < SKY_H; y++) {
    // 最下段がちょうど地平、最上段がちょうど天頂になるように取る
    const el = elevationAt(y / (SKY_H - 1));
    for (let x = 0; x < SKY_W; x++) {
      const c = skyColor(key, ((x + 0.5) / SKY_W - 0.5) * 360, el);
      const o = (y * SKY_W + x) * 4;
      out[o] = c[0];
      out[o + 1] = c[1];
      out[o + 2] = c[2];
      out[o + 3] = 1;
    }
  }
  return out;
}
