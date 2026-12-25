/**
 * 機体の動きと灯の明るさ。three にも画面にも依存しない計算だけを置く。
 *
 * 位置は「再生位置（秒）」だけで決まる。以前は描画のたびに目標へ少しずつ近づけていたので、
 * 60 回/秒の画面で形になるまで約 10 秒、120 回/秒で約 20 秒と、端末の速さで結果が変わっていた。
 *
 * - 演目の間：形そのものの動き（poseAt）
 * - 切り替え：切り替えの少し前から次の形へ移る（TRANSITION）
 * - シーク：今の位置と速さから SEEK 秒で、再生位置の姿へ合流する（停止中でも進む）
 */
import { TRANSITION, motionClock, poseAt } from '~/lib/formationMotion';
import { DRONE_COUNT, FORMATIONS, formationColors } from '~/lib/formations';
import { CENTER_Y } from '~/lib/shapes';
import type { PaletteKey } from '~/types/formations';

const N = DRONE_COUNT * 3;

const { lead: LEAD, total: TRANSIT } = TRANSITION;
/** 切り替えで、最初の機体と最後の機体が動き始める時刻の差（秒） */
export const STAGGER = 1.2;
/** シークのあと、全機が着くまで（秒）。操作への返事なので、切り替えより短くする。近くへ動くだけなら SEEK_NEAR まで縮める */
export const SEEK = 6;
export const SEEK_NEAR = 2.5;
/** 最初に表示するとき、灯がともり切るまで（秒） */
export const IGNITE = 1.8;

/**
 * 移動の途中で群れ全体をふくらませる割合。2 つの形の中間では、機体の間隔が元の 1/√2 まで縮むので、
 * その分を水平に広げて補う。上下は、海面と画面の上端に余裕が無いので小さめにして、全体を少し持ち上げる
 */
const BLOOM = { horizontal: 0.45, vertical: 0.25, lift: 12 } as const;
/** 移動の途中で群れ全体を縦の軸のまわりに回す角度（ラジアン）。まっすぐでなく弧を描く。全機が一緒に回るので間隔は変わらない */
const SWIRL = 0.18;
/** 移動中の灯の明るさ（着いているときを 1 とする）。見た目 */
const TRAVEL_LIGHT = 0.26;

/** 0→1 へ、両端の速度と加速度が 0 になる移り方（最小躍度の軌道。Flash・Hogan 1985） */
export function minJerk(x: number): number {
  const t = x <= 0 ? 0 : x >= 1 ? 1 : x;
  return t * t * t * (10 + t * (6 * t - 15));
}

/** 両端で速さが 0 になる 0→1 */
function smooth(x: number, from: number, to: number): number {
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** 形の間を移る割合 s のとき、群れ全体をどれだけふくらませるか（0..1、s=0.5 で 1） */
function bloomAt(s: number): number {
  return (1 / Math.sqrt((1 - s) * (1 - s) + s * s) - 1) / (Math.SQRT2 - 1);
}

/**
 * 移動の進み x（0..1）での灯の明るさ。動き始めに落とし、着く少し前からともす。depth は落とす深さ（0..1）、
 * from と to は出発と到着の明るさ。暗いまま行き先が変わっても、いまの明るさからつなぐ（暗さを掛け合わせない）
 */
export function travelLight(x: number, depth = 1, from = 1, to = 1): number {
  const cruise = 1 - depth * (1 - TRAVEL_LIGHT);
  return from + (cruise - from) * smooth(x, 0, 0.18) + (to - cruise) * smooth(x, 0.76, 1);
}

/** 再生位置 t（秒）に当たる演目の番号 */
export function formationAt(t: number): number {
  let idx = 0;
  for (let i = 0; i < FORMATIONS.length; i++) if (t >= FORMATIONS[i]!.start) idx = i;
  return idx;
}

/** 0 番からの剰余（負でも 0 以上） */
const wrap = (i: number) => (i + FORMATIONS.length) % FORMATIONS.length;

/** 2 つの位置の間の移動を、機体ごとにどうずらし、どれだけ灯を落とすか */
interface Leg {
  /** 出発（シークでは到着）の順（0..1） */
  order: Float32Array;
  /** 灯を落とす深さ（0..1）。ほとんど動かない機体は落とさない */
  dim: Float32Array;
  /** いちばん遠くへ動く機体の移動距離（m） */
  reach: number;
}

/**
 * 順番は、前後の位置の中間が高い機体から。中間で近くを通る機体どうしは順番もほぼ同じになるので、
 * 時間をずらしても互いに近づきにくい
 */
function planLeg(from: Float32Array, to: Float32Array): Leg {
  const order = new Float32Array(DRONE_COUNT);
  const dim = new Float32Array(DRONE_COUNT);
  let lo = Infinity;
  let hi = -Infinity;
  let reach = 0;
  for (let i = 0; i < DRONE_COUNT; i++) {
    const o = i * 3;
    const mid = -(from[o + 1]! + to[o + 1]!);
    order[i] = mid;
    lo = Math.min(lo, mid);
    hi = Math.max(hi, mid);
    const travel = Math.hypot(
      to[o]! - from[o]!,
      to[o + 1]! - from[o + 1]!,
      to[o + 2]! - from[o + 2]!
    );
    dim[i] = smooth(travel, 2, 12);
    reach = Math.max(reach, travel);
  }
  const span = hi - lo || 1;
  for (let i = 0; i < DRONE_COUNT; i++) order[i] = (order[i]! - lo) / span;
  return { order, dim, reach };
}

/**
 * 1 機ぶんの、移動の途中の位置を out に書く。a→b を割合 s で移り、群れ全体のふくらみと回転を重ねる。
 * sway は、ふくらみと回転をどれだけ付けるか（0..1）
 */
function placeOnArc(
  sway: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  s: number,
  out: Float32Array,
  o: number
): void {
  const g = sway * bloomAt(s);
  const h = 1 + BLOOM.horizontal * g;
  const a = SWIRL * g;
  const c = Math.cos(a) * h;
  const d = Math.sin(a) * h;
  const x = ax + (bx - ax) * s;
  const y = ay + (by - ay) * s - CENTER_Y;
  const z = az + (bz - az) * s;
  out[o] = x * c + z * d;
  out[o + 1] = CENTER_Y + y * (1 + BLOOM.vertical * g) + BLOOM.lift * g;
  out[o + 2] = z * c - x * d;
}

export interface Flock {
  /** 機体の位置（m）。DRONE_COUNT×3 */
  readonly positions: Float32Array;
  /** 機体の灯の色（線形の RGB。明るさも掛けてある）。DRONE_COUNT×3 */
  readonly colors: Float32Array;
  /** シークへの合流や最初の点灯など、停止中でも進む動きが残っているか */
  readonly busy: boolean;
  /** 配色を変える。次の update から効く */
  setPalette: (key: PaletteKey) => void;
  /**
   * 再生位置が外から t へ変えられたときに呼ぶ。姿はまだ変わらず、続く update で動き出す。
   * rate は、直前まで update の elapsed 1 秒あたり再生位置が何秒進んでいたか（停止中は 0）
   */
  seek: (t: number, rate: number) => void;
  /** 再生位置 t の姿にする。elapsed は前回から進んだ時間（秒）で、シークの合流と点灯を進める */
  update: (t: number, elapsed: number) => void;
}

/**
 * 群れを作る。t0 は最初の再生位置で、その演目の形に並んだ状態から始まる。
 * ignite なら、最初の表示で灯を下から順にともす（「動きを減らす」設定ではすぐ全部ともす）
 */
export function createFlock(t0: number, palette: PaletteKey, ignite: boolean): Flock {
  const positions = new Float32Array(N);
  const colors = new Float32Array(N);
  /** 灯の色と、明るさ（着いているときを 1 とする）。colors はこの 2 つの積 */
  const tint = new Float32Array(N);
  const light = new Float32Array(DRONE_COUNT);
  const poseA = new Float32Array(N);
  const poseB = new Float32Array(N);
  const colorA = new Float32Array(N);
  const colorB = new Float32Array(N);

  /** この演目には、前の演目からの移動を付けない（最初の表示とシークの着地点） */
  let arrived = formationAt(t0);
  let igniteAt = ignite ? 0 : IGNITE;
  let colorKey = '';
  /** いまの切り替えの段取り。legFrom は出発する演目 */
  let leg: Leg | null = null;
  let legFrom = -1;
  /** 直前の update の再生位置 */
  let lastT = t0;

  /** シークの合流。出発点の位置・速さ・灯の色・明るさと、経った時間・着くまでの時間（秒） */
  let join: {
    from: Float32Array;
    velocity: Float32Array;
    tint: Float32Array;
    light: Float32Array;
    leg: Leg;
    age: number;
    duration: number;
    sway: number;
  } | null = null;

  /** 2 つの演目の色を用意する。波紋は波と一緒に色が動くので、毎回計算し直す */
  function loadColors(a: number, ta: number, b: number, tb: number) {
    const key = `${palette}/${a}/${b}`;
    const same = key === colorKey;
    colorKey = key;
    if (!same || FORMATIONS[a]!.id === 'wave') formationColors(a, palette, colorA, ta);
    if (b >= 0 && (!same || FORMATIONS[b]!.id === 'wave')) formationColors(b, palette, colorB, tb);
  }

  /** 再生位置 t の、予定どおりの姿を positions・tint・light に書く */
  function schedule(t: number) {
    const k = formationAt(t);
    const f = FORMATIONS[k]!;
    const local = t - f.start;
    let from = k;
    let to = -1;
    let age = 0;
    if (local < TRANSIT - LEAD && k !== arrived) {
      from = wrap(k - 1);
      to = k;
      age = local + LEAD;
    } else if (local > f.dur - LEAD) {
      to = wrap(k + 1);
      age = local - (f.dur - LEAD);
    }
    const a = FORMATIONS[from]!;
    // 前の演目は長さを超えた時刻、次の演目は負の時刻になる
    const ta = motionClock(to === k ? a.dur + local : local, a.dur);
    poseAt(a.id, a.targets, ta, poseA);
    if (to < 0) {
      loadColors(from, ta, -1, 0);
      positions.set(poseA);
      tint.set(colorA);
      light.fill(1);
      return;
    }
    const b = FORMATIONS[to]!;
    const tb = motionClock(to === k ? local : local - f.dur, b.dur);
    poseAt(b.id, b.targets, tb, poseB);
    loadColors(from, ta, to, tb);
    if (!leg || legFrom !== from) {
      legFrom = from;
      const end = new Float32Array(N);
      poseAt(a.id, a.targets, motionClock(a.dur, a.dur), end);
      leg = planLeg(end, b.targets);
    }
    for (let i = 0; i < DRONE_COUNT; i++) {
      const o = i * 3;
      const x = (age - leg.order[i]! * STAGGER) / (TRANSIT - STAGGER);
      placeOnArc(
        1,
        poseA[o]!,
        poseA[o + 1]!,
        poseA[o + 2]!,
        poseB[o]!,
        poseB[o + 1]!,
        poseB[o + 2]!,
        minJerk(x),
        positions,
        o
      );
      const mix = smooth(x, 0.3, 0.75);
      light[i] = travelLight(x, leg.dim[i]);
      for (let c = 0; c < 3; c++) {
        const p = colorA[o + c]!;
        tint[o + c] = p + (colorB[o + c]! - p) * mix;
      }
    }
  }

  /** シークの合流を、予定どおりの姿に重ねる */
  function applyJoin() {
    if (!join) return;
    const { from, velocity, age, duration, sway } = join;
    for (let i = 0; i < DRONE_COUNT; i++) {
      const o = i * 3;
      // 全機が同時に、それまでの速さのまま動き出し、着く時刻だけをずらす
      const flight = duration - STAGGER * (1 - join.leg.order[i]!);
      const x = Math.max(0, Math.min(1, age / flight));
      // 初めの速さの分だけ進む量（5 次のエルミート補間。着くまでに 0 へ戻る）
      const carry = flight * (x + x * x * x * (-6 + x * (8 - 3 * x)));
      placeOnArc(
        sway,
        from[o]! + velocity[o]! * carry,
        from[o + 1]! + velocity[o + 1]! * carry,
        from[o + 2]! + velocity[o + 2]! * carry,
        positions[o]!,
        positions[o + 1]!,
        positions[o + 2]!,
        minJerk(x),
        positions,
        o
      );
      const mix = smooth(x, 0.2, 0.7);
      light[i] = travelLight(x, join.leg.dim[i], join.light[i], light[i]);
      for (let c = 0; c < 3; c++) {
        const p = join.tint[o + c]!;
        tint[o + c] = p + (tint[o + c]! - p) * mix;
      }
    }
    if (age >= duration) join = null;
  }

  /** 色と明るさを掛けて colors に書く。最初の点灯では、低い機体から順にともす */
  function paint() {
    for (let i = 0; i < DRONE_COUNT; i++) {
      const o = i * 3;
      let k = light[i]!;
      if (igniteAt < IGNITE) {
        const lag = Math.min(1, positions[o + 1]! / 140) * 0.6;
        k *= smooth(igniteAt / IGNITE, lag, lag + 0.4);
      }
      for (let c = 0; c < 3; c++) colors[o + c] = tint[o + c]! * k;
    }
  }

  function place(t: number) {
    schedule(t);
    applyJoin();
    paint();
  }

  place(t0);

  return {
    positions,
    colors,
    get busy() {
      return join !== null || igniteAt < IGNITE;
    },
    setPalette(key) {
      palette = key;
    },
    seek(t, rate) {
      const from = positions.slice();
      const start = { tint: tint.slice(), light: light.slice() };
      const velocity = new Float32Array(N);
      if (rate > 0 || join) {
        // 今の速さは、わずかに先の姿との差から求める。描画の間隔に左右されない
        const eps = 1 / 60;
        if (join) join.age += eps;
        place(lastT + eps * rate);
        for (let o = 0; o < N; o++) velocity[o] = (positions[o]! - from[o]!) / eps;
      }
      arrived = formationAt(t);
      join = null;
      schedule(t);
      const plan = planLeg(from, positions);
      // 近くへ動くだけのときは、短い時間でまっすぐ動く
      const far = smooth(plan.reach, 8, 60);
      join = {
        from,
        velocity,
        ...start,
        leg: plan,
        age: 0,
        duration: SEEK_NEAR + (SEEK - SEEK_NEAR) * far,
        sway: far,
      };
      // 姿はまだ変えない。続けてもう一度呼ばれても、いまの姿から出発する
      positions.set(from);
      tint.set(start.tint);
      light.set(start.light);
      paint();
      lastT = t;
    },
    update(t, elapsed) {
      if (join) join.age += elapsed;
      igniteAt = Math.min(IGNITE, igniteAt + elapsed);
      // 次の演目に入ったら、着地点の印を外す（通しで一周して戻ってきたときは、前の演目から移ってくる）
      if (arrived >= 0 && formationAt(t) !== arrived) arrived = -1;
      place(t);
      lastT = t;
    },
  };
}
