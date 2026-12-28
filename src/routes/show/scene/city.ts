import { prng } from '~/lib/prng';
import { addBridge, addFarLights, addShips } from './harbor';
import { type City, type Ridge, SHORE } from './layout';
import { litFromSeats } from './sightline';
import { addShoreLamps, addTown } from './town';

/** 岬の丘：先へ向かって低くなり、橋のたもとは崖になる */
const CAPE = { from: SHORE.cape, to: SHORE.strait, slopes: [0.75, 0.1] } as const;

/**
 * 山と岬：距離・左右の端（度）・高さ（m）・細かい凹凸の強さ・空の光を返す割合と、
 * 左右の斜面の長さ（全体の幅に対する割合）
 */
const RIDGES = [
  { radius: 16000, from: -78, to: 40, slopes: [0.5, 0.5], height: 620, rough: 1, wall: 0.5 },
  { radius: 11000, from: -20, to: 84, slopes: [0.5, 0.5], height: 330, rough: 1, wall: 0.42 },
  { radius: 1440, ...CAPE, height: 62, rough: 0.6, wall: 0.22 },
] as const;

/** 稜線の細かさ（1 本あたりの区切りの数） */
const RIDGE_STEPS = 96;

/** 端からの割合 t で 0 から 1 まで上る斜面 */
const slope = (t: number, length: number) =>
  Math.sin((Math.PI / 2) * Math.min(1, Math.max(0, t) / length)) ** 0.6;

function makeRidge(o: (typeof RIDGES)[number], rand: () => number): Ridge {
  const phase = [rand() * 6, rand() * 6, rand() * 6] as const;
  const points = Array.from({ length: RIDGE_STEPS + 1 }, (_, i) => {
    const t = i / RIDGE_STEPS;
    const bumps =
      0.62 +
      0.24 * Math.sin(t * 9 + phase[0]) +
      o.rough * (0.1 * Math.sin(t * 31 + phase[1]) + 0.05 * Math.sin(t * 83 + phase[2]));
    // 両端は 0 まで下げて、海や平地へつなげる
    const ends = slope(t, o.slopes[0]) * slope(1 - t, o.slopes[1]);
    return [o.from + (o.to - o.from) * t, o.height * ends * bumps] as const;
  });
  return { radius: o.radius, wall: o.wall, points };
}

/** 対岸の街・つり橋・船・山の全部。乱数の種を固定しているので、毎回同じ景色になる */
export function makeCity(): City {
  const city: City = { boxes: [], ridges: [], lights: [] };
  addTown(city, prng(505));
  addShoreLamps(city, prng(33));
  addBridge(city, prng(48));
  addShips(city);
  addFarLights(city, prng(90));
  city.lights = litFromSeats(city);
  const rand = prng(16);
  city.ridges = RIDGES.map((r) => makeRidge(r, rand));
  return city;
}
