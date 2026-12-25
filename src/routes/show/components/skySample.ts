import { linearToSrgb } from '~/lib/colorRamp';
import type { SkyKey } from '~/types/formations';
import { skyColor } from '../scene/sky';

/** 見本に使う仰角（度）。観客席の画面に入る範囲を、上の端から地平のすぐ上まで */
const ELEVATIONS = [40, 17, 6, 1];

/** 空の見本（CSS の背景）。舞台と同じ計算（scene/sky.ts）から正面の空の色を取るので、見た目が食い違わない */
export function skySample(key: SkyKey): string {
  const stops = ELEVATIONS.map((elevation) => {
    const rgb = skyColor(key, 0, elevation).map((v) => Math.round(linearToSrgb(v) * 255));
    return `rgb(${rgb.join(' ')})`;
  });
  return `linear-gradient(${stops.join(', ')})`;
}
