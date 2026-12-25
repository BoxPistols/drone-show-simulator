import type { SceneQuality } from '../scene/environment';

/** 解像度の上限（devicePixelRatio 換算）。光点のにじみは柔らかく、これ以上は GPU の負担の割に差が出ない */
const DPR_CAP = 1.5;
const DPR_CAP_LITE = 1;

/** 端末の devicePixelRatio と軽量モードから、解像度の上限を決める */
export function dprCap(deviceDpr: number, lite: boolean): number {
  return Math.min(Math.max(0.5, deviceDpr || 1), lite ? DPR_CAP_LITE : DPR_CAP);
}

/**
 * 背景の描き込みの段。自動調整が解像度を等倍より下げたら、波と映り込みも減らす。
 * もともと等倍に届かない画面（ブラウザを縮小表示しているとき）は、下がったことにしない
 */
export function sceneQuality(dpr: number, cap: number, lite: boolean): SceneQuality {
  if (lite) return 'lite';
  return dpr >= Math.min(1, cap) ? 'high' : 'mid';
}
