import { droneIdFromIndex } from '~/lib/droneId';
import type { ScreenPoint } from '../picking';

/** 札を出す機体と理由（マウスを乗せている / 小窓で見ている） */
export interface LabelItem {
  index: number;
  kind: 'hover' | 'pip';
}

export interface DroneLabels {
  /** 札を並べ直す。project は機体の画面上の位置（CSS ピクセル）。見えなければ null を返す */
  update: (
    items: readonly LabelItem[],
    project: (index: number) => ScreenPoint | null,
    view: { width: number; height: number }
  ) => void;
  dispose: () => void;
}

/**
 * 機体 ID の札。3D の点の上に DOM で重ね、描画のたびに投影した位置へ動かす。
 * 同じ情報は画面の操作部品にもあるので、読み上げからは外す
 */
export function createLabels(root: HTMLElement): DroneLabels {
  const layer = document.createElement('div');
  layer.className = 'drone-labels';
  layer.setAttribute('aria-hidden', 'true');
  root.appendChild(layer);
  const pool: HTMLDivElement[] = [];

  return {
    update(items, project, view) {
      items.forEach((item, k) => {
        let node = pool[k];
        if (!node) {
          node = document.createElement('div');
          pool.push(node);
          layer.appendChild(node);
        }
        const p = project(item.index);
        if (!p || p.x < 0 || p.y < 0 || p.x > view.width || p.y > view.height) {
          node.style.display = 'none';
          return;
        }
        // 文字は CSS の attr(data-id) で出す（点の位置に置いた幅 0 の要素から、札だけをずらして描くため）
        const text = droneIdFromIndex(item.index);
        const cls = `drone-label ${item.kind}`;
        if (node.dataset.id !== text) node.dataset.id = text;
        if (node.className !== cls) node.className = cls;
        node.style.display = '';
        node.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
      });
      for (let k = items.length; k < pool.length; k++) pool[k]!.style.display = 'none';
    },
    dispose() {
      layer.remove();
    },
  };
}
