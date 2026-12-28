/**
 * 前の形のどの機体が、次の形のどこへ飛ぶかを決める。
 *
 * 番号順のまま結ぶと、隣どうしの機体がばらばらの方向へ飛び、交差だらけになる。
 * 1. 両方の点を、空間を軸ごとに半分ずつ分けた順（k-d 木の葉の順）に並べ、同じ順番どうしを結ぶ
 * 2. 行き先を入れ替えたほうが移動距離の 2 乗の合計が減る 2 機がいる限り、入れ替える
 *
 * 2 が終わると、どの 2 機も (a_i - a_j)・(b_i - b_j) >= 0 になる。このとき全機が同時に直線で動けば、
 * 2 機の間は |(1-s)Δa + sΔb| >= sqrt((1-s)² + s²)・min(|Δa|, |Δb|) を下回らず、形の中での間隔の 1/√2 までしか縮まない。
 * 距離の 2 乗の和を最小にする割り当てが衝突を避けるのに使えることは、Turpin・Michael・Kumar
 * 「CAPT: Concurrent assignment and planning of trajectories for multiple robots」（2014）による
 */

/** 分ける軸の順（0=x, 1=y, 2=z）。上下から始めると、上の機体は上へ、下の機体は下へ向かう */
const AXES = [1, 0, 2] as const;

/** k-d 木の葉の順に並べた番号 */
function leafOrder(p: Float32Array): Uint16Array {
  const n = p.length / 3;
  const order = Uint16Array.from({ length: n }, (_, i) => i);
  const split = (lo: number, hi: number, depth: number) => {
    if (hi - lo < 2) return;
    const c = AXES[depth % AXES.length]!;
    order.subarray(lo, hi).sort((a, b) => p[a * 3 + c]! - p[b * 3 + c]! || a - b);
    const mid = (lo + hi) >> 1;
    split(lo, mid, depth + 1);
    split(mid, hi, depth + 1);
  };
  split(0, n, 0);
  return order;
}

/**
 * from の i 番の機体が shape のどの点へ飛ぶかを返す（shape の点の番号）。両方の点の数は同じ
 */
export function matchTo(from: Float32Array, shape: Float32Array): Uint16Array {
  const n = from.length / 3;
  const leavesFrom = leafOrder(from);
  const leavesTo = leafOrder(shape);
  const pick = new Uint16Array(n);
  leavesFrom.forEach((drone, k) => (pick[drone] = leavesTo[k]!));

  // 行き先を入れ替えると 2 乗の合計が減る組を、なくなるまで入れ替える。
  // 1 組ごとに合計が必ず減るので終わる。回数の上限は念のため
  const to = permute(shape, pick);
  for (let sweep = 0; sweep < 100; sweep++) {
    let swapped = false;
    for (let i = 0; i < n; i++) {
      const p = i * 3;
      const ax = from[p]!;
      const ay = from[p + 1]!;
      const az = from[p + 2]!;
      let bx = to[p]!;
      let by = to[p + 1]!;
      let bz = to[p + 2]!;
      for (let j = i + 1, q = p + 3; j < n; j++, q += 3) {
        const cx = to[q]!;
        const cy = to[q + 1]!;
        const cz = to[q + 2]!;
        const dot =
          (ax - from[q]!) * (bx - cx) +
          (ay - from[q + 1]!) * (by - cy) +
          (az - from[q + 2]!) * (bz - cz);
        if (dot >= -1e-3) continue;
        to[q] = bx;
        to[q + 1] = by;
        to[q + 2] = bz;
        bx = cx;
        by = cy;
        bz = cz;
        const t = pick[i]!;
        pick[i] = pick[j]!;
        pick[j] = t;
        swapped = true;
      }
      to[p] = bx;
      to[p + 1] = by;
      to[p + 2] = bz;
    }
    if (!swapped) break;
  }
  return pick;
}

/** 点を pick の順に並べ替える */
export function permute(shape: Float32Array, pick: Uint16Array): Float32Array {
  const out = new Float32Array(pick.length * 3);
  pick.forEach((from, i) => out.set(shape.subarray(from * 3, from * 3 + 3), i * 3));
  return out;
}
