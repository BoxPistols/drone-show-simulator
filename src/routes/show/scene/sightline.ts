import { type Box, type City, type Light, polar, SEAT } from './layout';
import { wrapDegrees } from './sky';

/**
 * 観客席から見て、手前の建物に隠れる灯を除く。
 *
 * 灯は奥行きの比較をせずに建物の後から塗るので、置いたままにすると、奥の建物の灯が手前の建物を透けて見える
 */

type Point = Readonly<Record<'x' | 'y' | 'z', number>>;

/** 灯を確かめる席（度）。その灯が画面の中央に見える席と、左右の端の近くに見える席 */
const TURNS = [-22, 0, 22] as const;
/** 灯が付いている建物とみなす、壁からの距離（m）。看板や屋上の灯は、自分の建物には隠れない */
const OWN_WALL = 2;
/**
 * 席から灯への線が、灯の方位から外れる角度の上限（度）。
 * どの席の線も原点から 120m 以内（320m × sin 22 度）を通り、建物は 1200m より遠くにあるので、6 度までに収まる
 */
const LEAN = 6;
/** 建物をまとめて選ぶ、方位の区切り（度） */
const SECTOR = 4;

const RAD = Math.PI / 180;
const azimuthOf = (p: { x: number; z: number }) => Math.atan2(p.x, -p.z) / RAD;

/** from から to へ引いた線が、箱の中を通るか */
export function crosses(from: Point, to: Point, b: Box): boolean {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  const cx = from.x - b.x;
  const cz = from.z - b.z;
  // 上から見て、箱を囲む円にも届かない線を先に除く。ほとんどの組み合わせはここで終わる
  const side = dx * cz - dz * cx;
  if (side * side * 4 > (b.w * b.w + b.d * b.d) * (dx * dx + dz * dz)) return false;
  const cos = Math.cos(b.yaw);
  const sin = Math.sin(b.yaw);
  let enter = 0;
  let leave = 1;
  // 箱の向きに合わせた幅・奥行き・高さの順に、[線の始まり, 進む量, 箱の半分の長さ]
  for (const [at, step, half] of [
    [cx * cos - cz * sin, dx * cos - dz * sin, b.w / 2],
    [cx * sin + cz * cos, dx * sin + dz * cos, b.d / 2],
    [from.y - b.y - b.h / 2, to.y - from.y, b.h / 2],
  ] as const) {
    if (step === 0) {
      if (Math.abs(at) > half) return false;
      continue;
    }
    const reach = half / Math.abs(step);
    enter = Math.max(enter, -at / step - reach);
    leave = Math.min(leave, -at / step + reach);
    if (enter >= leave) return false;
  }
  return true;
}

function visible(light: Light, boxes: readonly Box[]): boolean {
  const own = (b: Box) =>
    Math.hypot(light.x - b.x, light.z - b.z) < Math.hypot(b.w, b.d) / 2 + OWN_WALL;
  const seen = TURNS.filter((turn) => {
    const eye = { ...polar(azimuthOf(light) + turn + 180, SEAT.distance), y: SEAT.eye };
    return !boxes.some((b) => crosses(eye, light, b) && !own(b));
  });
  return seen.length * 2 > TURNS.length;
}

/** 半分より多くの席から見える灯だけを残す。動く船の灯はそのまま残す */
export function litFromSeats(city: Pick<City, 'boxes' | 'lights'>): Light[] {
  const walls = city.boxes
    .filter((b) => b.route === 0)
    .map((b) => {
      const half = Math.atan2(Math.hypot(b.w, b.d) / 2, Math.hypot(b.x, b.z));
      return { box: b, azimuth: azimuthOf(b), reach: half / RAD + LEAN + SECTOR / 2 };
    });
  // 起動時の計算を短くするため、間に入り得る建物を、方位の区切りごとに 1 回だけ選ぶ
  const sectors = new Map<number, Box[]>();
  const around = (sector: number) => {
    const found =
      sectors.get(sector) ??
      walls
        .filter((w) => Math.abs(wrapDegrees(w.azimuth - sector * SECTOR)) < w.reach)
        .map((w) => w.box);
    sectors.set(sector, found);
    return found;
  };
  return city.lights.filter(
    (l) => l.route > 0 || visible(l, around(Math.round(azimuthOf(l) / SECTOR)))
  );
}
