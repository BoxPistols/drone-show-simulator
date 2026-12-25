/**
 * 格子や一覧の中を矢印で動くときの、次の番号（0 始まり）。動かすキーでなければ null。
 * タブで止まるのは一覧の中の 1 か所だけにし、その中は矢印で動く（660 回タブを押さなくて済むように）。
 */
export function nextIndex(
  key: string,
  at: number,
  count: number,
  /** 1 行に並ぶ数。縦 1 列の一覧は 1 */
  cols: number,
  /** PageUp / PageDown で動く行数 */
  pageRows = 6
): number | null {
  if (count <= 0) return null;
  const last = count - 1;
  // 行をまたぐ動き：下の行が途中で終わっていたら最後の 1 つへ。いちばん端の行では動かない
  const byRows = (rows: number) => {
    const to = at + rows * cols;
    if (to < 0) return at % cols;
    if (to <= last) return to;
    return Math.floor(at / cols) === Math.floor(last / cols) ? at : last;
  };
  switch (key) {
    case 'ArrowRight':
      return cols === 1 ? null : Math.min(at + 1, last);
    case 'ArrowLeft':
      return cols === 1 ? null : Math.max(at - 1, 0);
    case 'ArrowDown':
      return byRows(1);
    case 'ArrowUp':
      return byRows(-1);
    case 'PageDown':
      return byRows(pageRows);
    case 'PageUp':
      return byRows(-pageRows);
    case 'Home':
      return 0;
    case 'End':
      return last;
    default:
      return null;
  }
}

/** 画面に並んでいる列の数（CSS grid が決めた実際の数） */
export function gridColumns(grid: Element | null): number {
  if (!grid) return 1;
  const tracks = window.getComputedStyle(grid).gridTemplateColumns;
  return Math.max(1, tracks.split(' ').filter(Boolean).length);
}
