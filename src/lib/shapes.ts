/**
 * 形の座標を作る純粋関数。どれも n 機ぶんの Float32Array（長さ n*3）を返す。
 * 1 単位は 1m、海面は y=0。どの形も高さ 5〜140m に収まる。
 *
 * 銀河は点をずらすが、種を固定した乱数なので、同じ n なら毎回同じ座標になる。
 *
 * 機体どうしは MIN_SEPARATION_M 以上離す（formations.test.ts で確かめる）。
 *
 * 平たい形（円環・波紋・銀河）は、観客席の側（+z）が高くなる向きに傾ける。観客は海面の近くから見上げるので、
 * 水平に置くと真横から見た線になってしまう。傾けても機体の間隔は変わらない。
 */
import { prng } from './prng';

const GOLDEN_ANGLE = 2.399963229728653;
const TAU = Math.PI * 2;
// 機体間の最小距離（m）。小型の演出用機体で一般に取られる間隔の下限の目安
export const MIN_SEPARATION_M = 1.5;

/** 形の中心の高さ（m）。心臓だけは縦に長いので少し上 */
export const CENTER_Y = 60;

/** 平たい形の傾き（ラジアン）。0 で水平、増やすほど観客席の側が高くなる。値は見た目 */
export const TILT = { torus: 0.7, wave: 0.55, galaxy: 0.72 } as const;

type Vec3 = [number, number, number];

/** 高さの差 y と奥行き z を、x 軸のまわりに angle だけ傾ける。正で +z の側が上がる */
export function tiltX(y: number, z: number, angle: number): [number, number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [y * c + z * s, z * c - y * s];
}

/** 点の列を Float32Array にまとめる */
function pack(points: readonly Vec3[]): Float32Array {
  const out = new Float32Array(points.length * 3);
  points.forEach((p, i) => out.set(p, i * 3));
  return out;
}

/**
 * 曲線 at(t)（t=0..1）を長さで等分して n 点を置く。媒介変数を等間隔に取ると、曲がりの急な所や
 * 半径の小さい所で点が詰まるため。closed なら最後の点と最初の点の間も同じ間隔、開いた曲線なら両端にも置く
 */
function alongCurve(n: number, at: (t: number) => Vec3, closed: boolean): Vec3[] {
  // 曲線を折れ線とみなす細かさ。1 区間の長さが点の間隔の 1/4 以下になる
  const STEPS = Math.max(512, n * 4);
  const len = new Float64Array(STEPS + 1);
  let prev = at(0);
  for (let s = 1; s <= STEPS; s++) {
    const cur = at(s / STEPS);
    len[s] = len[s - 1]! + Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
    prev = cur;
  }
  const out: Vec3[] = [];
  let s = 0;
  for (let i = 0; i < n; i++) {
    const want = (len[STEPS]! * i) / Math.max(1, closed ? n : n - 1);
    while (s < STEPS - 1 && len[s + 1]! < want) s++;
    const f = (want - len[s]!) / (len[s + 1]! - len[s]! || 1);
    out.push(at((s + f) / STEPS));
  }
  return out;
}

/** 球（半径 55m）。北極から南極へ黄金角で並べる（フィボナッチ球）。機体管理の「割当」の図も同じ並びで描く */
export function fSphere(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const R = 55;
  const phi = Math.PI * (Math.sqrt(5) - 1);
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const theta = phi * i;
    out[i * 3] = Math.cos(theta) * r * R;
    out[i * 3 + 1] = y * R + CENTER_Y;
    out[i * 3 + 2] = Math.sin(theta) * r * R;
  }
  return out;
}

/** 1 本の螺旋。高さ 10〜130m を 7 回りで昇り、上ほど細い（半径 31→20m） */
export function fHelix(n: number): Float32Array {
  const turns = 7;
  return pack(
    alongCurve(
      n,
      (t) => {
        const a = t * turns * TAU;
        const r = 31 - 11 * t;
        return [Math.cos(a) * r, 10 + t * 120, Math.sin(a) * r];
      },
      false
    )
  );
}

/** 円環。中心の円の半径 55m、管の半径 16m。管のまわりの列を少しずつ回し、面に斜めの筋を作る */
export function fTorus(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const R = 55;
  const r = 16;
  const uCount = 44;
  const vCount = Math.ceil(n / uCount);
  // 管を 1 周する間に輪に沿ってずらす機体の数。整数なら継ぎ目が出ない
  const twist = 7;
  for (let i = 0; i < n; i++) {
    const iv = Math.floor(i / uCount);
    const u = (((i % uCount) + (iv / vCount) * twist) / uCount) * TAU;
    const v = (iv / vCount) * TAU;
    const w = R + r * Math.cos(v);
    const [y, z] = tiltX(r * Math.sin(v), w * Math.sin(u), TILT.torus);
    out[i * 3] = w * Math.cos(u);
    out[i * 3 + 1] = CENTER_Y + y;
    out[i * 3 + 2] = z;
  }
  return out;
}

/** 波紋の格子の間隔（m） */
const WAVE_PITCH = 4.3;

/**
 * 波紋の高さ（m）。中心からの距離 d（m）と時刻 t（秒）で決まり、外へ伝わって弱まる。
 * 波長 約 33m・周期 約 6.6 秒のさざ波に、ゆるいうねりを重ねる。値は見た目
 */
export function waveHeight(d: number, t: number): number {
  return Math.sin(d * 0.19 - t * 0.95) * (6 - d * 0.03) + Math.cos(d * 0.05 - t * 0.4) * 2;
}

/** 傾いた格子（660 機なら 30×22）の上を波が伝わる。上下にしか動かないので、水平の間隔は変わらない */
export function fWave(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const cols = Math.ceil(Math.sqrt((n * 30) / 22));
  const rows = Math.ceil(n / cols);
  for (let i = 0; i < n; i++) {
    const x = ((i % cols) - (cols - 1) / 2) * WAVE_PITCH;
    const s = (Math.floor(i / cols) - (rows - 1) / 2) * WAVE_PITCH;
    const [y, z] = tiltX(0, s, TILT.wave);
    out[i * 3] = x;
    out[i * 3 + 1] = CENTER_Y + y + waveHeight(Math.hypot(x, s), 0);
    out[i * 3 + 2] = z;
  }
  return out;
}

/** 二重螺旋の寸法。色の割り当て（帯 A・帯 B・ラング）でも使う */
export const DNA = { turns: 3, radius: 24, bottom: 8, height: 120 } as const;

/** 二重螺旋の、高さ y（m）での帯 A の角度（ラジアン）。帯 B は反対側（+π） */
export function dnaAngle(y: number): number {
  return ((y - DNA.bottom) / DNA.height) * DNA.turns * TAU;
}

/**
 * 二重螺旋。22 機を 1 段として、16 機を 2 本の帯に、6 機をその間に渡すラングに使う（660 機で 30 段）。
 * 22 で割り切れない残りは帯に回す
 */
export function fDoubleHelix(n: number): Float32Array {
  const levels = Math.floor(n / 22);
  const rung = 6;
  const strand = n - levels * rung;
  const perStrand = Math.ceil(strand / 2);
  const points: Vec3[] = [];
  for (let i = 0; i < strand; i++) {
    const t = (Math.floor(i / 2) + 0.5) / perStrand;
    const y = DNA.bottom + t * DNA.height;
    const a = dnaAngle(y) + (i % 2) * Math.PI;
    points.push([Math.cos(a) * DNA.radius, y, Math.sin(a) * DNA.radius]);
  }
  for (let l = 0; l < levels; l++) {
    const y = DNA.bottom + ((l + 0.5) / levels) * DNA.height;
    const a = dnaAngle(y);
    for (let k = 0; k < rung; k++) {
      // 帯から帯までの直径を 7 等分した、内側の 6 点
      const r = DNA.radius * (((k + 1) / (rung + 1)) * 2 - 1);
      points.push([Math.cos(a) * r, y, Math.sin(a) * r]);
    }
  }
  return pack(points);
}

/** 立方体の頂点の符号。隣り合う（1 つだけ符号の違う）頂点の組が 12 本の辺になる */
const CUBE_CORNERS: readonly Vec3[] = [0, 1, 2, 3, 4, 5, 6, 7].map((b) => [
  b & 1 ? 1 : -1,
  b & 2 ? 1 : -1,
  b & 4 ? 1 : -1,
]);

/** 立方体の始まりの向き（ラジアン）。正面を向けると四角にしか見えないので、斜めから見せる。値は見た目 */
export const CUBE_YAW = 0.5;

/** 1 辺 100m の立方体の枠。12 本の辺に同じ数ずつ置く。角は 3 本の辺が共有するので置かない */
export function fCube(n: number): Float32Array {
  const S = 50;
  const per = Math.ceil(n / 12);
  const c = Math.cos(CUBE_YAW);
  const s = Math.sin(CUBE_YAW);
  const points: Vec3[] = [];
  CUBE_CORNERS.forEach((a, i) => {
    for (const bit of [1, 2, 4]) {
      if (i & bit) continue;
      const b = CUBE_CORNERS[i | bit]!;
      for (let k = 0; k < per && points.length < n; k++) {
        const t = (k + 1) / (per + 1);
        const [x, y, z] = [0, 1, 2].map((i) => (a[i]! + (b[i]! - a[i]!) * t) * S) as Vec3;
        points.push([x * c + z * s, y + CENTER_Y, z * c - x * s]);
      }
    }
  });
  return pack(points);
}

/** 銀河の寸法（m）。中心のふくらみの半径と、腕の始まりと終わりの半径 */
export const GALAXY = { core: 10, inner: 12, outer: 70 } as const;

/**
 * 4 本腕の渦巻銀河。中心のふくらみに約 13%、残りを腕に置く。
 * 腕は対数螺旋（r = 12·e^(0.256θ)、開き角 約14度。渦巻銀河の腕は 10〜20 度ほど）で、外ほど幅を広く散らす
 */
export function fGalaxy(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const arms = 4;
  const rand = prng(0x6a1a);
  const nCore = Math.round(n * 0.13);
  const growth = 0.256;
  const put = (i: number, x: number, h: number, s: number) => {
    const [y, z] = tiltX(h, s, TILT.galaxy);
    out[i * 3] = x;
    out[i * 3 + 1] = CENTER_Y + y;
    out[i * 3 + 2] = z;
  };
  for (let i = 0; i < nCore; i++) {
    const t = (i + 0.5) / nCore;
    const r = Math.sqrt(t) * GALAXY.core;
    const a = i * GOLDEN_ANGLE;
    // 中心ほど厚い
    put(i, Math.cos(a) * r, (rand() - 0.5) * 9 * (1 - t), Math.sin(a) * r);
  }
  for (let i = nCore; i < n; i++) {
    const k = i - nCore;
    const t = Math.floor(k / arms) / Math.max(1, Math.ceil((n - nCore) / arms) - 1);
    const r = GALAXY.inner + (GALAXY.outer - GALAXY.inner) * t;
    const a = Math.log(r / GALAXY.inner) / growth + ((k % arms) / arms) * TAU;
    // ずらした結果が既に置いた機体に近すぎれば、ずらし方を引き直す（引き直すほど広く散らす）
    for (let tries = 0; tries < 60; tries++) {
      const width = (2 + 4 * t) * (1 + tries * 0.05);
      const across = (rand() + rand() - 1) * width;
      const along = (rand() - 0.5) * 2;
      const rr = r + across;
      const aa = a + along / r;
      put(i, Math.cos(aa) * rr, (rand() - 0.5) * 4, Math.sin(aa) * rr);
      if (!tooClose(out, i)) break;
    }
  }
  return out;
}

// i番目の機体が、0..i-1番目のどれかと MIN_SEPARATION_M 未満か（丸め誤差の分だけ余裕を見る）
function tooClose(p: Float32Array, i: number): boolean {
  const limit = (MIN_SEPARATION_M * 1.05) ** 2;
  const x = p[i * 3]!;
  const y = p[i * 3 + 1]!;
  const z = p[i * 3 + 2]!;
  for (let o = 0; o < i * 3; o += 3) {
    const dx = p[o]! - x;
    const dy = p[o + 1]! - y;
    const dz = p[o + 2]! - z;
    if (dx * dx + dy * dy + dz * dz < limit) return true;
  }
  return false;
}

/** 心臓の寸法。色の割り当てでも使う */
export const HEART = {
  /** 曲線の 1 目盛りの長さ（m）。幅は約 141m */
  scale: 4.4,
  /** 縮める中心の高さ（m） */
  centerY: 72,
  /** 入れ子の輪郭の縮小率。外側が 1 */
  layers: [1, 0.84, 0.68],
  /** 輪郭 1 本ごとに手前へ出す量（m） */
  relief: 5,
} as const;

/** 心臓の形の曲線（よく使われる媒介変数の式）。縮める中心が原点に来るよう 2.5 目盛り上げてある */
const heartAt = (t: number): [number, number] => [
  16 * Math.pow(Math.sin(t), 3),
  13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.5,
];

/**
 * 入れ子にした 3 本の閉じた輪郭で描く心臓。機数は輪郭の長さに比例させる。
 * 上のくぼみと下の先端は、左右の曲線が接したまま合わさって機体が重なるので、左右の間が開くまでは中央に 1 機だけ置く
 */
export function fHeart(n: number): Float32Array {
  const points: Vec3[] = [];
  const total = HEART.layers.reduce((s, v) => s + v, 0);
  let left = n;
  HEART.layers.forEach((shrink, layer) => {
    const last = layer === HEART.layers.length - 1;
    // 左右の組で置くので偶数にそろえる
    const count = last ? left : 2 * Math.round((n * shrink) / total / 2);
    left -= count;
    const k = HEART.scale * shrink;
    const z = layer * HEART.relief;
    const at = (t: number): Vec3 => {
      const [x, y] = heartAt(t);
      return [x * k, HEART.centerY + y * k, z];
    };
    // 左右の間が、境目で斜めに近づく分の余裕も含めて開く所。くぼみ側（t0）と先端側（t1）
    const open = (t: number) => 2 * at(t)[0] >= MIN_SEPARATION_M * 1.1;
    let t0 = 0;
    while (!open(t0)) t0 += 1e-3;
    let t1 = Math.PI;
    while (!open(t1)) t1 -= 1e-3;
    const pairs = Math.floor((count - 2) / 2);
    for (const [x, y] of alongCurve(pairs, (t) => at(t0 + (t1 - t0) * t), false)) {
      points.push([x, y, z], [-x, y, z]);
    }
    // くぼみと先端の、開いていない区間の真ん中
    points.push([0, (at(0)[1] + at(t0)[1]) / 2, z]);
    points.push([0, (at(Math.PI)[1] + at(t1)[1]) / 2, z]);
    // 奇数の余りは中心に置く
    if (count % 2 === 1) points.push([0, HEART.centerY, z]);
  });
  return pack(points);
}

/** 熊の顔の部品。色の割り当てに使う */
export type BearPart = 'outline' | 'fill' | 'innerEar' | 'eye' | 'muzzle' | 'nose';

/** 熊の顔の寸法（m）。原点は顔の中心で、x は右、y は上。値は見た目 */
export const BEAR = {
  head: { rx: 52, ry: 43 },
  ear: { x: 39, y: 33, r: 17, inner: 9 },
  eye: { x: 21, y: 4, r: 5.6, clear: 9.5 },
  muzzle: { x: 0, y: -16, rx: 20, ry: 14 },
  nose: { x: 0, y: -10, rx: 6.6, ry: 4.4 },
  mouth: { x: 5, y: -18, r: 5 },
} as const;

/** (x, y) が、中心 (cx, cy)・半径 (rx, ry) の楕円のどこにあるか。1 で縁、1 未満で内側 */
const inEllipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number) =>
  Math.hypot((x - cx) / rx, (y - cy) / ry);

/** 熊の顔の座標 (x, y)（中心からの m）が、どの部品か */
export function bearPart(x: number, y: number): BearPart {
  const { head, ear, eye, muzzle, nose, mouth } = BEAR;
  const ax = Math.abs(x);
  if (inEllipse(ax, y, eye.x, eye.y, eye.r, eye.r) < 1.1) return 'eye';
  if (inEllipse(x, y, nose.x, nose.y, nose.rx, nose.ry) < 1.1) return 'nose';
  if (y < mouth.y + 1 && Math.abs(Math.hypot(ax - mouth.x, y - mouth.y) - mouth.r) < 0.8)
    return 'nose';
  if (inEllipse(x, y, muzzle.x, muzzle.y, muzzle.rx, muzzle.ry) < 1.05) return 'muzzle';
  const h = inEllipse(x, y, 0, 0, head.rx, head.ry);
  if (h < 1.005 && h > 0.985) return 'outline';
  if (h < 1) return 'fill';
  return inEllipse(ax, y, ear.x, ear.y, ear.r, ear.r) < 0.8 ? 'innerEar' : 'outline';
}

/**
 * 正面を向いた熊の顔。輪郭（頭と耳）・目・鼻と口・マズルの縁を密に置き、残りで頭の中を粗く埋める。
 * 目とマズルのまわりは空けて、離れて見ても目鼻が読めるようにする。顔は中央ほど手前に出る。
 *
 * 部品ごとの機数は 660 機での比を保ち、近すぎる所は置かずに頭の中へ回す
 */
export function fBear(n: number): Float32Array {
  const { head, ear, eye, muzzle, nose, mouth } = BEAR;
  const flat: [number, number][] = [];
  /** 既に置いた機体から gap（m）以上離れていれば置く */
  const put = (x: number, y: number, gap: number): boolean => {
    if (flat.length >= n) return false;
    for (const [px, py] of flat) if (Math.hypot(px - x, py - y) < gap) return false;
    flat.push([x, y]);
    return true;
  };
  const gap = MIN_SEPARATION_M * 1.03;
  const share = (part: number) => Math.round((n * part) / 660);
  const line = (count: number, at: (t: number) => [number, number], closed = false) => {
    for (const [x, y] of alongCurve(count, (t) => [...at(t), 0], closed)) put(x, y, gap);
  };
  const disc = (count: number, cx: number, cy: number, rx: number, ry: number) => {
    for (let i = 0; i < count; i++) {
      const r = Math.sqrt((i + 0.5) / count);
      const a = i * GOLDEN_ANGLE;
      put(cx + Math.cos(a) * r * rx, cy + Math.sin(a) * r * ry, gap);
    }
  };
  /** 左右の両方に置く */
  const sides = [1, -1];

  for (const s of sides) disc(share(24), s * eye.x, eye.y, eye.r, eye.r);
  disc(share(20), nose.x, nose.y, nose.rx, nose.ry);
  // 口は、鼻の下から左右へ開く 2 つの弧
  for (const s of sides) {
    line(share(7), (t) => {
      const a = Math.PI * (1 + t);
      return [s * (mouth.x + Math.cos(a) * mouth.r), mouth.y + Math.sin(a) * mouth.r];
    });
  }
  const ring = (cx: number, cy: number, rx: number, ry: number) => (t: number) =>
    [cx + Math.sin(t * TAU) * rx, cy + Math.cos(t * TAU) * ry] as [number, number];
  line(share(44), ring(muzzle.x, muzzle.y, muzzle.rx, muzzle.ry), true);
  line(share(136), ring(0, 0, head.rx, head.ry), true);
  // 耳は、頭の楕円から出ている弧だけ
  const outside = (x: number, y: number, margin: number) =>
    inEllipse(x, y, 0, 0, head.rx + margin, head.ry + margin) > 1;
  for (const s of sides) {
    const at = ring(s * ear.x, ear.y, ear.r, ear.r);
    const arc: number[] = [];
    for (let i = 0; i <= 720; i++) {
      // 頭の側（円の下半分の内寄り）から測り始めれば、弧が途中で切れない
      const t = i / 720 + (s > 0 ? 0.6 : 0.4);
      const [x, y] = at(t);
      if (outside(x, y, 1.6)) arc.push(t);
    }
    const from = arc[0]!;
    const to = arc[arc.length - 1]!;
    line(share(34), (t) => at(from + (to - from) * t));
    for (const [x, y] of discPoints(share(40), s * ear.x, ear.y, ear.inner)) {
      if (outside(x, y, 3.5)) put(x, y, gap);
    }
  }

  // 頭の中。縁・目・マズルから離した所だけに、残りの機体がちょうど収まるまで点の数を増やして置き直す。
  // 黄金角の並びは間隔がそろうので、離した所に置く限り、機体どうしの距離を 1 組ずつ調べなくてよい
  const placed = flat.length;
  let samples = n - placed;
  while (flat.length < n) {
    // 前の回で足りなかった数の半分ずつ増やす。入りすぎると外側の列が欠けるので、一度に全部は増やさない
    samples += Math.max(1, Math.floor((n - flat.length) / 2));
    flat.length = placed;
    for (let i = 0; i < samples && flat.length < n; i++) {
      const r = Math.sqrt((i + 0.5) / samples) * 0.94;
      const a = i * GOLDEN_ANGLE;
      const x = Math.cos(a) * r * head.rx;
      const y = Math.sin(a) * r * head.ry;
      if (Math.hypot(Math.abs(x) - eye.x, y - eye.y) < eye.clear) continue;
      if (inEllipse(x, y, muzzle.x, muzzle.y, muzzle.rx + 3, muzzle.ry + 3) < 1) continue;
      flat.push([x, y]);
    }
  }

  // 顔の丸み（m）。中央が手前（+z）で、マズルと鼻はさらに出る
  return pack(
    flat.map(([x, y]) => {
      const h = Math.min(1, inEllipse(x, y, 0, 0, head.rx, head.ry));
      const m = Math.min(1, inEllipse(x, y, muzzle.x, muzzle.y, muzzle.rx, muzzle.ry));
      return [x, CENTER_Y + y, 9 * (1 - h * h) + 6 * (1 - m * m)];
    })
  );
}

/** 半径 r（m）の円の中に黄金角で count 点を散らす */
function discPoints(count: number, cx: number, cy: number, r: number): [number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const rr = Math.sqrt((i + 0.5) / count) * r;
    const a = i * GOLDEN_ANGLE;
    return [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
  });
}
