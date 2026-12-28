/** 演目の形の、一番低い機体と一番高い機体の高さ（m）。目標座標（x, y, z の並び）の y から求める */
export function formationHeight(targets: Float32Array): { low: number; high: number } {
  let low = Infinity;
  let high = -Infinity;
  for (let i = 1; i < targets.length; i += 3) {
    const y = targets[i]!;
    if (y < low) low = y;
    if (y > high) high = y;
  }
  return high >= low ? { low, high } : { low: 0, high: 0 };
}
