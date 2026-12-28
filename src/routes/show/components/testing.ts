import type { HudInfo } from '../types';
import { createStore, type Store } from './store';

/** テスト用：舞台のループが返してくる値の入れ物 */
export function hudStore(over: Partial<HudInfo> = {}): Store<HudInfo> {
  return createStore<HudInfo>({ time: 0, fps: 60, dpr: 1, ...over });
}
