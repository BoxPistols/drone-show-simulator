import { prng } from '~/lib/prng';
import { EYE_M, type ShoreLight, type View } from './scene2d';
import { toneTable } from './tone';

/**
 * 海の映り込みの計算（DOM に依存しない）。
 *
 * 面が t だけ傾くと、反射の向きは 2t 変わる。低い目の高さから見る海では、上下に大きく、左右に小さくずれて映る。
 * そこで光をいったん「波の無い海に映った絵」に足し込み、画面の 1 目ずつ、そこの波の傾きの分だけずらした所を読む。
 * 細かすぎて見えない波の分は、ずらす代わりに上下へぼかす。足し算は光の量（線形の RGB）で行う。
 */

/** 計算の目の大きさ（CSS の px）。波は横に長く見えるので、横は粗くてよい */
const CELL = { x: 3, y: 2 } as const;
/** これより広い画面では目も同じ割合で大きくし、計算の量を増やさない（CSS の px） */
const FULL_WIDTH = 900;
/** 海面の傾きの標準偏差（1 方向あたり）。Cox・Munk（1954）の式で、風がほとんど無いときの値（観賞ページの海と同じ） */
const SLOPE = 0.037;
/** 形が見える大きさの波：数・長さの範囲（m）・傾きの分散に占める割合（見た目） */
const SWELL = { count: 12, min: 1.6, max: 18, share: 0.75 } as const;
/** 重力加速度（m/s²） */
const G = 9.81;
/** 三角のぼかしの、すその半幅 ÷ 標準偏差（√6） */
const TENT = 2.45;
/** 横のにじみの倍率（見た目）。式のとおり（1）だと、隣の光と溶け合って 1 枚の板に見える */
const SIDEWAYS = 0.5;
/** 重なった光は明るい所で白へ近づくので、3 より上は見分けられない */
const tone = toneTable(3);

/** 1 つの波。k は横と奥行きの向きの波数（ラジアン/m）、a は横と奥行きの向きの傾きの振れ幅 */
interface Swell {
  readonly length: number;
  readonly kx: number;
  readonly kz: number;
  readonly ax: number;
  readonly az: number;
  /** 角速度（ラジアン/秒）と位相 */
  readonly omega: number;
  readonly phase: number;
}

/** 長さ・向き・位相を散らした正弦波の組。角速度は、深い水の波の式 ω = √(g・k) */
function makeSwells(): Swell[] {
  const rand = prng(20260731);
  const { count, min, max, share } = SWELL;
  /** 2 方向の傾きの分散の合計が、全体の share になるように、同じ大きさで割り振る */
  const a = 2 * SLOPE * Math.sqrt(share / count);
  return Array.from({ length: count }, (_, i) => {
    const length = min * (max / min) ** ((i + rand()) / count);
    const heading = (rand() + rand() - 1) * 1.3; // こちらへ向かう向きのまわりに散らす（ラジアン。見た目）
    const k = (2 * Math.PI) / length;
    const [x, z] = [Math.sin(heading), Math.cos(heading)];
    return {
      length,
      kx: k * x,
      kz: k * z,
      ax: a * x,
      az: a * z,
      omega: Math.sqrt(G * k),
      phase: rand() * 2 * Math.PI,
    };
  });
}

export interface Sea {
  /** 絵の大きさ（目の数）と、1 目の大きさ（CSS の px） */
  readonly cols: number;
  readonly rows: number;
  readonly cell: { readonly x: number; readonly y: number };
  /** 画面の値（RGBA、不透明）。空と海を焼いた背景に、足し算で重ねる */
  readonly pixels: Uint8ClampedArray<ArrayBuffer>;
  /**
   * 新しいコマを始める。背景は横へなめらかに動くので、岸の灯とそろうように目をずらす。
   * @param left 背景の左端から、画面の左端までの長さ（px）
   * @returns 絵を貼る横の位置（px、0 以下）
   */
  begin(left: number): number;
  /**
   * 編隊の光を 1 つ足す。
   * @param x 画面の左端からの位置（px）
   * @param below 波の無い海なら映る所（水平線から下へ px）
   * @param colors 明るさ（線形の RGB）の並びと、その中の位置
   * @param area 光っている広さ（px²）。明るさ × 広さが光の量で、波で広がった分だけ薄まる
   */
  add(x: number, below: number, colors: Float32Array, at: number, area: number): void;
  /**
   * pixels に描く。
   * @param time 波の時刻（秒）
   * @param distance 編隊までの距離（m）。編隊の真下より奥の海には、編隊の光は映らない
   */
  render(time: number, distance: number): void;
}

/** @param span 背景の幅（px）。岸の灯の位置はこの中で数える */
export function makeSea(v: View, shoreLights: readonly ShoreLight[], span: number): Sea {
  const scale = Math.max(1, v.w / FULL_WIDTH);
  const cell = { x: CELL.x * scale, y: CELL.y * scale };
  const cols = Math.ceil(v.w / cell.x) + 1;
  const rows = Math.max(1, Math.ceil((v.h - v.horizon) / cell.y));
  /** 傾き 1 あたり、映る所が上下に動く目の数 */
  const lift = (2 * v.focal) / cell.y;
  /** 波の無い海に映った絵の行数。画面の下端より下に映る分も、波でずれて見えることがある */
  const deep = rows + Math.ceil(lift * SLOPE * 3);
  const wide = cols * 3;
  const light = new Float32Array(deep * wide);
  /** light を上から 2 回足し上げた表。三角のぼかしが、幅によらず 3 か所を読むだけで求まる */
  const sums = new Float32Array((deep + 1) * wide);
  const running = new Float32Array(wide);
  const slopeX = new Float32Array(cols);
  const slopeZ = new Float32Array(cols);
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255);
  const swells = makeSwells();
  /** sums の行の先頭。絵の外に出た行は、端の行にする */
  const line = (row: number) => Math.max(0, Math.min(deep, row)) * wide;
  /** 編隊の光がある列の範囲 */
  let from = cols;
  let to = 0;
  /** 背景の左端から絵の左端までの目の数と、画面の左端が絵の中でずれる長さ（px） */
  let shift = 0;
  let nudge = 0;

  /** 行ごとの、水平線から下への長さ（px）・海面までの距離（m）・反射する割合 */
  const lines = Array.from({ length: rows }, (_, row) => {
    const below = (row + 0.5) * cell.y;
    const down = Math.sin(Math.atan(below / v.focal));
    // 浅い角度ほどよく反射する（Schlick の近似、水の正面の反射率 0.02）。波で向きがばらつく分だけ弱める
    const shine = 0.02 + 0.98 * (1 - Math.hypot(down, 2 * SLOPE)) ** 5;
    return { below, far: (v.focal * EYE_M) / below, shine };
  });

  /** 岸の灯の筋を、波の平均で描いた絵。背景と一緒に横へ動く */
  const shoreCols = Math.ceil(span / cell.x) + 2;
  const shore = new Float32Array(rows * shoreCols * 3);
  for (const { x, below: at, far, color } of shoreLights) {
    lines.forEach(({ below, far: here, shine }, row) => {
      const beyond = 1 - here / far;
      if (beyond <= 0) return;
      // 縦と横のにじみ（標準偏差、px）。灯がここに映る割合は、要る傾きの確率で決まり、広がった分だけ薄まる
      const tall = 2 * v.focal * SLOPE * beyond;
      const blur = 1.2 * scale + 2 * SLOPE * SIDEWAYS * below;
      const need = (below - at) / tall;
      const strength = (Math.exp((-need * need) / 2) * shine) / (2 * Math.PI * tall * blur);
      const middle = x / cell.x - 0.5;
      const reach = (blur * 3) / cell.x;
      const end = Math.min(shoreCols - 1, Math.ceil(middle + reach));
      for (let col = Math.max(0, Math.floor(middle - reach)); col <= end; col++) {
        const d = ((col - middle) * cell.x) / blur;
        const k = strength * Math.exp((-d * d) / 2);
        for (let c = 0; c < 3; c++) shore[(row * shoreCols + col) * 3 + c]! += color[c]! * k;
      }
    });
  }

  /** 1 行ぶんの波の傾きを slopeX と slopeZ に書く。見える大きさの波だけを足し、残りの傾きの標準偏差を返す */
  const wavesAt = (far: number, time: number) => {
    slopeX.fill(0);
    slopeZ.fill(0);
    let hidden = 1;
    /** 1 目が海の上で占める、奥行きと横の長さ（m） */
    const foot = (cell.y * far * far) / (v.focal * EYE_M);
    const side = (cell.x * far) / v.focal;
    for (const w of swells) {
      // 1 つの波が 3 目より細かくなる辺りで消していく
      const keep = Math.exp(-(((foot * 3) / w.length) ** 2));
      if (keep < 0.03) continue;
      hidden -= (SWELL.share / SWELL.count) * keep * keep;
      const start = w.kz * far + w.omega * time + w.phase - (w.kx * side * cols) / 2;
      let cos = Math.cos(start);
      let sin = Math.sin(start);
      // 隣の列へは回転を掛けて進む。三角関数の計算が、行ごとに 2 組で済む
      const turnCos = Math.cos(w.kx * side);
      const turnSin = Math.sin(w.kx * side);
      const ax = w.ax * keep;
      const az = w.az * keep;
      for (let col = 0; col < cols; col++) {
        slopeX[col]! += ax * cos;
        slopeZ[col]! += az * cos;
        const next = cos * turnCos - sin * turnSin;
        sin = sin * turnCos + cos * turnSin;
        cos = next;
      }
    }
    return SLOPE * Math.sqrt(hidden);
  };

  return {
    cols,
    rows,
    cell,
    pixels,
    begin(left) {
      light.fill(0);
      from = cols;
      to = 0;
      shift = Math.floor(left / cell.x);
      nudge = left - shift * cell.x;
      return -nudge;
    },
    add(x, below, colors, at, area) {
      const row = Math.round(below / cell.y - 0.5);
      if (row < 0 || row >= deep) return;
      const middle = (x + nudge) / cell.x - 0.5;
      // 横のにじみも三角で広げる。下に映る光ほど広がる
      const half = 1 + (TENT * 2 * SLOPE * SIDEWAYS * below) / cell.x;
      const first = Math.max(0, Math.ceil(middle - half));
      const last = Math.min(cols - 1, Math.floor(middle + half));
      const share = area / (half * cell.x * cell.y);
      for (let col = first; col <= last; col++) {
        const k = (1 - Math.abs(col - middle) / half) * share;
        const o = row * wide + col * 3;
        light[o]! += colors[at]! * k;
        light[o + 1]! += colors[at + 1]! * k;
        light[o + 2]! += colors[at + 2]! * k;
      }
      from = Math.min(from, first);
      to = Math.max(to, last + 1);
    },
    render(time, distance) {
      running.fill(0);
      for (let row = 0; row < deep; row++) {
        const o = row * wide;
        for (let i = from * 3; i < to * 3; i++) {
          running[i]! += light[o + i]!;
          sums[o + wide + i] = sums[o + i]! + running[i]!;
        }
      }
      for (let row = 0; row < rows; row++) {
        const { below, far, shine } = lines[row]!;
        const rough = wavesAt(far, time);
        /** 岸の灯がここに映るのに要る傾き。平均の絵を、この行の波の形に合わせて明るい所と暗い所に分ける */
        const need = below / (2 * v.focal);
        const mean = (SLOPE / rough) * Math.exp((need * need) / (2 * SLOPE * SLOPE));
        /** 編隊が、この行の海面よりどれだけ先にあるか（0〜1）。先にある分だけ大きくずれる */
        const beyond = Math.max(0, 1 - far / distance);
        const reach = lift * beyond;
        const blur = Math.max(2, Math.round(TENT * rough * reach));
        const gain = (shine * Math.min(1, beyond / 0.6) ** 2) / (blur * blur);
        for (let col = 0; col < cols; col++) {
          const side = (2 * slopeX[col]! * below) / cell.x;
          const tilt = slopeZ[col]!;
          const off = (need + tilt) / rough;
          const streak = mean * Math.exp((-off * off) / 2);
          const at = Math.max(0, Math.min(shoreCols - 1, Math.round(col + shift + side)));
          const s = (row * shoreCols + at) * 3;
          let r = shore[s]! * streak;
          let g = shore[s + 1]! * streak;
          let b = shore[s + 2]! * streak;
          const seen = Math.round(col + side);
          if (seen >= from && seen < to) {
            const middle = Math.round(row + tilt * reach);
            const lo = line(middle - blur) + seen * 3;
            const mid = line(middle) + seen * 3;
            const hi = line(middle + blur) + seen * 3;
            r += gain * Math.max(0, sums[hi]! - 2 * sums[mid]! + sums[lo]!);
            g += gain * Math.max(0, sums[hi + 1]! - 2 * sums[mid + 1]! + sums[lo + 1]!);
            b += gain * Math.max(0, sums[hi + 2]! - 2 * sums[mid + 2]! + sums[lo + 2]!);
          }
          const p = (row * cols + col) * 4;
          pixels[p] = tone(r);
          pixels[p + 1] = tone(g);
          pixels[p + 2] = tone(b);
        }
      }
    },
  };
}
