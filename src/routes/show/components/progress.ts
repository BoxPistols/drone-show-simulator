/** 0〜1 の、演目ごとの進み具合。まだ始まっていなければ 0、終わっていれば 1 */
export function actProgress(time: number, start: number, dur: number): number {
  if (dur <= 0) return time >= start ? 1 : 0;
  return Math.max(0, Math.min(1, (time - start) / dur));
}
