import { prng } from '~/lib/prng';
import { addBridge, addFarLights, addShips } from './harbor';
import { type City, type Ridge, SHORE } from './layout';
import { addShoreLamps, addTown } from './town';

/** 山と岬：距離・左右の端（度）・高さ（m）・細かい凹凸の強さ・空の光を返す割合 */
const RIDGES = [
  { radius: 16000, from: -78, to: 40, height: 620, rough: 1, wall: 0.5 },
  { radius: 11000, from: -20, to: 84, height: 330, rough: 1, wall: 0.42 },
  { radius: 1440, from: SHORE.cape, to: SHORE.strait + 1, height: 52, rough: 0.6, wall: 0.22 },
] as const;

/** 稜線の細かさ（1 本あたりの区切りの数） */
const RIDGE_STEPS = 96;

function makeRidge(o: (typeof RIDGES)[number], rand: () => number): Ridge {
  const phase = [rand() * 6, rand() * 6, rand() * 6] as const;
  const points = Array.from({ length: RIDGE_STEPS + 1 }, (_, i) => {
    const t = i / RIDGE_STEPS;
    const bumps =
      0.62 +
      0.24 * Math.sin(t * 9 + phase[0]) +
      o.rough * (0.1 * Math.sin(t * 31 + phase[1]) + 0.05 * Math.sin(t * 83 + phase[2]));
    // 両端は 0 まで下げて、海や平地へつなげる
    const ends = Math.sin(Math.PI * t) ** 0.6;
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
  const rand = prng(16);
  city.ridges = RIDGES.map((r) => makeRidge(r, rand));
  return city;
}
