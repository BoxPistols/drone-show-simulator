import { type City, polar } from './layout';
import type { Rgb } from './sky';

/**
 * 海に映る街並みの形。方位 2 度ごとの「建物の高さの平均」と「窓明かりをならした色」にまとめる。
 * 波でにじんで細部は残らないので、建物を 1 棟ずつ映すより、この帯を映すほうが軽くて見た目も変わらない
 */
export interface Band {
  x: number;
  z: number;
  /** 屋根の高さの平均（m） */
  height: number;
  /** 帯の中心から隣の帯の中心までの長さ（m） */
  width: number;
  /** 窓明かりをならした色（線形 RGB） */
  color: Rgb;
}

/** いちばん手前の列までのおよその距離（m）。奥の建物の高さを、ここから見た高さに直して比べる */
const FRONT_M = 1300;
/** 帯の幅と、高さを平均するための細かい刻み（度） */
const BAND_DEG = 2;
const STEP_DEG = 0.25;

export function skylineBands(city: Pick<City, 'boxes'>, panels: readonly Rgb[]): Band[] {
  const slots = Math.round(360 / STEP_DEG);
  const top = new Float32Array(slots);
  const sum = new Float32Array(slots * 4);
  const near = new Float32Array(slots).fill(Infinity);
  for (const b of city.boxes) {
    if (b.route > 0 || b.panel === null) continue;
    const r = Math.hypot(b.x, b.z);
    const az = (Math.atan2(b.x, -b.z) * 180) / Math.PI;
    const half = (((b.w + b.d) / 4 / r) * 180) / Math.PI;
    const color = panels[b.panel]!;
    for (let s = Math.ceil((az - half) / STEP_DEG); s <= (az + half) / STEP_DEG; s++) {
      const i = (((s + slots / 2) % slots) + slots) % slots;
      top[i] = Math.max(top[i]!, ((b.y + b.h) * FRONT_M) / r);
      near[i] = Math.min(near[i]!, r);
      for (let ch = 0; ch < 3; ch++) sum[i * 4 + ch]! += color[ch]! * b.glow * b.h;
      sum[i * 4 + 3]! += b.h;
    }
  }
  const bands: Band[] = [];
  const per = BAND_DEG / STEP_DEG;
  for (let i = 0; i < slots; i += per) {
    let height = 0;
    let radius = Infinity;
    const c = [0, 0, 0, 0];
    for (let j = i; j < i + per; j++) {
      height += top[j]! / per;
      radius = Math.min(radius, near[j]!);
      for (let ch = 0; ch < 4; ch++) c[ch]! += sum[j * 4 + ch]!;
    }
    if (height < 1) continue;
    const k = 1 / c[3]!;
    bands.push({
      ...polar(i * STEP_DEG - 180 + BAND_DEG / 2, radius),
      height: (height * radius) / FRONT_M,
      width: (radius * BAND_DEG * Math.PI) / 180,
      color: [c[0]! * k, c[1]! * k, c[2]! * k],
    });
  }
  return bands;
}
