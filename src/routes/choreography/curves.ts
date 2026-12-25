import type { EasingFn } from '~/lib/easing';
import type { EasingName } from '~/types/formations';

/** 動き方の名前。画面にはこの日本語を出す（保存と書き出しは元の名前のまま） */
export const EASING_LABEL: Readonly<Record<EasingName, string>> = {
  Linear: '一定',
  'Ease-in': '加速',
  'Ease-out': '減速',
  'Ease-both': 'なめらか',
  Elastic: '弾む',
};

/** 曲線の SVG の path。左下 (x, y) から、幅 w・高さ h の枠に描く。弾む曲線は枠の上へはみ出す */
export function easingPath(fn: EasingFn, x: number, y: number, w: number, h: number): string {
  const STEPS = 32; // 折れ線の数。弾む曲線もなめらかに見える
  let d = '';
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    d += `${i === 0 ? 'M' : 'L'}${(x + t * w).toFixed(1)} ${(y - fn(t) * h).toFixed(1)}`;
  }
  return d;
}
