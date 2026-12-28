import { CENTER_Y } from '~/lib/shapes';
import type { FormationId } from '~/types/formations';
import { shapeOf } from './motion';

/** 小さな絵の 1 辺（viewBox の単位）と、外側の余白 */
export const THUMB = 40;
const MARGIN = 5;
/** 絵に使う機数。熊の目や口まで分かる数（見た目） */
const COUNT = 330;
/** 見る位置：編隊の中心からの距離と、中心より低い分（m）。観客席の側から、近づけて奥行きを強める（見た目） */
const EYE = { far: 220, down: 54 } as const;

const cache = new Map<FormationId, string>();

/** 形を点の集まりで表す SVG の path。点 1 つを長さ 0 の線で書き、丸い線の端で見せる */
export function thumbPath(id: FormationId): string {
  const known = cache.get(id);
  if (known) return known;
  const { points } = shapeOf(id, COUNT);
  const flat: [number, number][] = [];
  for (let o = 0; o < points.length; o += 3) {
    const m = 1 / (EYE.far - points[o + 2]!);
    flat.push([points[o]! * m, -(points[o + 1]! - CENTER_Y + EYE.down) * m]);
  }
  const span = (k: 0 | 1) => {
    const v = flat.map((p) => p[k]);
    return [Math.min(...v), Math.max(...v)] as const;
  };
  const [x0, x1] = span(0);
  const [y0, y1] = span(1);
  const scale = (THUMB - MARGIN * 2) / Math.max(x1 - x0, y1 - y0);
  const path = flat
    .map(([x, y]) => {
      const px = THUMB / 2 + (x - (x0 + x1) / 2) * scale;
      const py = THUMB / 2 + (y - (y0 + y1) / 2) * scale;
      return `M${px.toFixed(1)} ${py.toFixed(1)}h0`;
    })
    .join('');
  cache.set(id, path);
  return path;
}
