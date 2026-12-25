/**
 * カメラの位置と向き。three には依存せず、数値だけで決める（単体テストで確かめる）。
 *
 * なめらかに寄せる計算は、すべて経過時間で行う。1 回の描画ごとに決まった割合で寄せると、
 * 120 回/秒の画面では 60 回/秒の 2 倍の速さで動いてしまうため。
 */
import { FORMATIONS } from '~/lib/formations';
import type { FormationId } from '~/types/formations';
import { SEAT } from '../scene/layout';
import type { CameraMode } from '../types';
import { minJerk } from './flock';

/** 注視点の高さ（m）。編隊（高さ 5〜135m）の中ほどより少し下を見て、海面の映り込みまで画面に入れる */
export const LOOK_Y = 45;
/** 観客の目の高さ（m） */
export const EYE_Y = SEAT.eye;
/** カメラはこれより低くしない（m）。海面（y=0）の下に潜らせない */
export const MIN_EYE_Y = 2;
/** 既定の距離（m） */
export const BASE_DIST = SEAT.distance;
/** 観客視点の画角と、機体目線の画角（度、縦）。機体目線は広めにして、近くの機体と編隊の両方を入れる */
export const FOV_ORBIT = 45;
export const FOV_DRONE = 75;

const DIST_MIN = 120;
/** 形になった編隊が収まる半径（m）。いちばん広いのは波紋の角で約 74m。残りは画面の端との余白 */
const FIT_RADIUS = 78;
/** 注視点から編隊の上端までの高さ（m）と余白 */
const FIT_TOP = 100;
/** 演目の切り替えで群れが広がっている間の余白（割合） */
const FIT_SPARE = 1.04;
/** 広がった群れに合わせて下がったあと、元の距離へ戻る速さ（1/秒）。約 4 秒かける（見た目） */
const SETTLE_RATE = 0.8;
const DIST_CAP = SEAT.reach;
const LAT_MAX = 70;

/** 自動の往復。左右の振れ幅（度）と、1 往復の時間（秒） */
const SWAY_DEG = 25;
const SWAY_PERIOD = 72;
/** 演目の正面へ寄せる速さ（1/秒）。約 5 秒で寄り切る */
const FRONT_RATE = 0.9;
/** ドラッグと拡大に追いつく速さ（1/秒）。60 回/秒で 1 回に 12% ずつ寄せるのと同じ */
const FOLLOW_RATE = 7.7;
/** 機体目線の見回し・画角に追いつく速さ（1/秒） */
const LOOK_RATE = 14;
/** 観客視点と一周する視点で、1px のドラッグで回る角度（度）。編隊の手前側が、指とほぼ同じだけ動く */
const DRAG_LON = 0.25;
const DRAG_LAT = 0.2;
/** 機体目線の見回しで、景色が指の何倍動くか。画面の端まで引かなくても後ろを向けるように、少し速くする（見た目） */
const LOOK_GAIN = 1.6;
/** 機体目線で、見上げと見下ろしの限り（ラジアン）。真上や真下では左右の向きが決まらない */
const PITCH_MAX = 1.4;
/** 機体目線で、編隊の中心へ向き直る速さ（1/秒）。位置は機体に固定し、向きだけを少し遅らせる */
const AIM_RATE = 3.3;
/** 表示領域のずれに追いつく速さ（1/秒） */
const INSET_RATE = 8;
/** 視点を切り替えるときの移動の時間（秒） */
const BLEND_SEC = 1.4;
/** 一周する視点の速さ（度/秒）。36 秒で一周。背景の街や海も回って見えるので、酔わない速さにする（見た目） */
const FLY_DEG_PER_SEC = 10;
/** 一周する視点の、見下ろす角度の中心と揺れ（度）。どの向きでも水平線と街が画面に残る範囲 */
const FLY_LAT = 3;
const FLY_LAT_SWING = 8;

/**
 * 演目ごとの正面（度）。0 は観客席の正面（+z）で、増やすと +x の側へ回り込む。
 * 平たい形（熊・心臓）は 0、立体は橋の見える側へ少し寄せる。値は見た目
 */
const FRONT_DEG: Readonly<Record<FormationId, number>> = {
  sphere: 10,
  helix: 16,
  torus: 6,
  wave: 0,
  bear: 0,
  dna: 14,
  cube: 8,
  heart: 0,
  galaxy: 4,
};

const RAD = Math.PI / 180;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
/** -180〜180 度に直す */
const wrapDeg = (d: number) => d - 360 * Math.round(d / 360);

type Vec3 = [number, number, number];

/** カメラの姿。dir は見る向き（長さ 1）、fov は縦の画角（度） */
export interface Pose {
  position: Vec3;
  dir: Vec3;
  fov: number;
}

/** 操作部品などが隠している、画面の右と下の幅（CSS ピクセル） */
export interface StageInset {
  right: number;
  bottom: number;
}

/** 隠れていない範囲の、画面の中心から端までの傾き（視線の先 1m あたり、横と上へ何 m まで写るか） */
function openTan(width: number, height: number, inset: StageInset): { side: number; up: number } {
  const t = Math.tan((FOV_ORBIT / 2) * RAD);
  const h = Math.max(1, height);
  return {
    side: (t * Math.max(width * 0.3, width - inset.right)) / h,
    up: (t * Math.max(h * 0.3, h - inset.bottom)) / h,
  };
}

/** 半径 r（m）の輪が、どの向きから見ても横に切れない距離（m） */
const ringDistance = (r: number, side: number) => r * Math.hypot(1, 1 / side);

/** 形になった編隊が、横にも縦にも切れない、いちばん近い距離（m） */
function nearestDistance(width: number, height: number, inset: StageInset): number {
  const { side, up } = openTan(width, height, inset);
  return Math.max(ringDistance(FIT_RADIUS, side), FIT_TOP / up);
}

/**
 * 形になった編隊を見せる距離（m）。
 * 縦長の画面では横の画角が狭くなるので遠ざかる。右や下に操作部品が出ているときは、残りの広さで考える
 */
export function fitDistance(width: number, height: number, inset: StageInset): number {
  return Math.min(DIST_CAP, Math.max(BASE_DIST, nearestDistance(width, height, inset)));
}

/** 既定の観客視点で、水平線が見える高さ。画面の上端を 0、下端を 1 とする */
export function seatHorizon(width: number, height: number, inset: StageInset): number {
  const dist = fitDistance(width, height, inset);
  const rise = Math.tan(Math.asin((LOOK_Y - EYE_Y) / dist)) / Math.tan((FOV_ORBIT / 2) * RAD);
  return (1 + rise) / 2 - inset.bottom / 2 / height;
}

/**
 * いまの機体の位置（m、x・y・z の並び）で、どの向きから見ても全機が画面に入る距離（m）。
 * 演目の切り替えでは群れがいちど広がるので、その間だけ下がるために使う
 */
export function flockDistance(
  positions: ArrayLike<number>,
  width: number,
  height: number,
  inset: StageInset
): number {
  const { side, up } = openTan(width, height, inset);
  let ring = 0;
  let top = 0;
  for (let o = 0; o < positions.length; o += 3) {
    const r = Math.hypot(positions[o]!, positions[o + 2]!);
    ring = Math.max(ring, r);
    // 手前へ来たときに、いちばん高く写る
    top = Math.max(top, r + (positions[o + 1]! - LOOK_Y) / up);
  }
  return FIT_SPARE * Math.max(ringDistance(ring, side), top);
}

/** 距離 dist（m）で、目の高さが MIN_EYE_Y を下回らない、いちばん低い見上げの角度（度） */
export function minLat(dist: number): number {
  return Math.asin(clamp((MIN_EYE_Y - LOOK_Y) / dist, -1, 0)) / RAD;
}

export interface RigInput {
  mode: CameraMode;
  /** 自動で動かすか（設定の「自動回転」） */
  rotate: boolean;
  playing: boolean;
  /** 利用者がドラッグしている間は true。自動の往復を止める */
  held: boolean;
  /** 演目の番号 */
  formation: number;
  /** 乗っている機体の番号と位置。機体目線のときだけ使う */
  hostId: number;
  host: Readonly<Vec3>;
  /** 編隊の中心 */
  center: Readonly<Vec3>;
  /** 全機の位置（m、x・y・z の並び）。群れが動いた回だけ渡す。広がった分だけカメラを下げる */
  flock?: ArrayLike<number>;
  /** 前回からの実時間（秒） */
  dt: number;
}

export interface CameraRig {
  readonly pose: Readonly<Pose>;
  /** 舞台の中心をずらす量（CSS ピクセル）。画面の中心が、隠れていない範囲の中心に来る */
  readonly shift: { readonly x: number; readonly y: number };
  setView: (width: number, height: number) => void;
  setInset: (inset: StageInset) => void;
  /** ドラッグ（CSS ピクセル）。編隊や景色が、指の動く向きについてくる */
  drag: (dx: number, dy: number, mode: CameraMode) => void;
  /** 拡大・縮小。ratio が 1 より大きいと遠ざかる（機体目線では画角が広がる） */
  zoom: (ratio: number, mode: CameraMode) => void;
  /** 利用者が動かした向き・高さ・距離・見回しをやめて、既定の構図へ戻す */
  recenter: () => void;
  /** 1 回ぶん進める。姿かずれが変わったら true */
  update: (input: RigInput) => boolean;
}

/**
 * @param instant 「動きを減らす」設定。視点の切り替えと表示領域のずれを、途中を見せずに切り替える
 */
export function createCameraRig(
  width: number,
  height: number,
  initial: { mode: CameraMode; formation: number; inset: StageInset },
  instant: boolean
): CameraRig {
  let viewW = width;
  let viewH = height;
  let inset = initial.inset;
  const shift = { x: inset.right / 2, y: inset.bottom / 2 };

  const frontOf = (formation: number) => FRONT_DEG[FORMATIONS[formation]?.id ?? 'sphere'];

  // ---- 観客視点。向き = 自動ぶん（正面 + 往復）+ 利用者がドラッグしたぶん ----
  const auto = {
    lon: frontOf(initial.formation),
    speed: 0,
    phase: 0,
    formation: initial.formation,
    /** 利用者が向きを選んだあとの、往復の中心（度）。選んでいなければ null で、演目の正面が中心になる */
    center: null as number | null,
  };
  const user = { lon: 0, tilt: 0, zoom: 1, returning: false };
  /** 目標に追いついていく、いまの値 */
  const cur = { lon: auto.lon, lat: 0, dist: fitDistance(viewW, viewH, inset) };
  /** 広がった群れを画面に入れるための距離（m）。広がるときはすぐ、縮むときはゆっくり合わせる */
  let roomy = 0;
  // ---- 一周 ----
  const fly = { lon: 0, tilt: 0, t: 0 };
  // ---- 機体目線。aim は編隊の中心への向き、look は利用者の見回し ----
  const aim = { theta: 0, phi: 0 };
  const look = { yaw: 0, pitch: 0, fov: FOV_DRONE, rYaw: 0, rPitch: 0, rFov: FOV_DRONE };

  let mode = initial.mode;
  let formation = initial.formation;
  let hostId = -1;
  let fresh = true;
  const pose: Pose = { position: [0, EYE_Y, BASE_DIST], dir: [0, 0, -1], fov: FOV_ORBIT };
  /** 視点を切り替えた時点の姿と、経った時間 */
  let blend: { from: Pose; age: number } | null = null;

  const lonNow = () => auto.lon + user.lon + fly.lon;
  /** 利用者の拡大・縮小を除いた距離（m） */
  const baseDist = () => Math.min(DIST_CAP, Math.max(fitDistance(viewW, viewH, inset), roomy));
  /** 観客席から編隊を見上げる角度（度、負）。目の高さが EYE_Y になる */
  const seatLat = () => Math.asin((EYE_Y - LOOK_Y) / baseDist()) / RAD;

  /** 一周する視点の、いまの自動の高さ（度） */
  const flyLat = () => FLY_LAT + FLY_LAT_SWING * Math.sin(fly.t * 0.09);

  /** 近い回り方で、演目の正面へ寄せ始める。利用者が選んだ向きは忘れる */
  function faceFront() {
    const from = lonNow();
    const lag = cur.lon - from;
    auto.lon = frontOf(formation);
    auto.speed = 0;
    auto.phase = 0;
    auto.center = null;
    fly.lon = 0;
    user.lon = wrapDeg(from - auto.lon);
    user.returning = true;
    cur.lon = lonNow() + lag;
  }

  function orbitGoal(input: RigInput, out: Pose) {
    const { dt } = input;
    if (input.mode === 'fly') {
      // 自動で一周しながら、高さと距離がゆるく揺れる（一時停止中も動く）
      fly.t += dt;
      fly.lon += dt * FLY_DEG_PER_SEC;
    } else if (input.rotate && input.playing && !input.held) {
      // 新しい演目は正面から見せ直す。利用者が向きを選んだあとは、その向きを中心に往復を続ける
      if (auto.formation !== input.formation && auto.center === null) auto.phase = 0;
      auto.phase += dt;
      const goal =
        (auto.center ?? frontOf(input.formation)) +
        SWAY_DEG * Math.sin((2 * Math.PI * auto.phase) / SWAY_PERIOD);
      // 行き過ぎないばね（臨界減衰）の、dt 秒後の正確な値
      const gap = auto.lon - goal;
      const b = auto.speed + FRONT_RATE * gap;
      const fall = Math.exp(-FRONT_RATE * dt);
      auto.lon = goal + (gap + b * dt) * fall;
      auto.speed = (b - FRONT_RATE * (gap + b * dt)) * fall;
    } else {
      auto.speed = 0;
    }
    auto.formation = input.formation;
    if (user.returning) user.lon *= Math.exp(-FRONT_RATE * dt);

    if (input.flock && !instant) {
      const need = flockDistance(input.flock, viewW, viewH, inset);
      roomy = need > roomy ? need : roomy + (need - roomy) * (1 - Math.exp(-SETTLE_RATE * dt));
    }
    const base = baseDist();
    let dist = clamp(base * user.zoom, DIST_MIN, Math.max(480, base * 1.5));
    let lat = seatLat() + user.tilt;
    if (input.mode === 'fly') {
      // 縦長の画面では、近づくときも編隊が切れない距離までにする
      const near = Math.max(nearestDistance(viewW, viewH, inset), roomy) * user.zoom;
      dist = Math.max(dist * (0.92 + 0.12 * Math.sin(fly.t * 0.06)), Math.min(dist, near));
      lat = flyLat() + fly.tilt;
    }
    lat = clamp(lat, minLat(dist), LAT_MAX);

    const k = fresh ? 1 : 1 - Math.exp(-FOLLOW_RATE * dt);
    cur.lon += (lonNow() - cur.lon) * k;
    cur.lat += (lat - cur.lat) * k;
    cur.dist += (dist - cur.dist) * k;

    const lonR = cur.lon * RAD;
    const latR = cur.lat * RAD;
    const x = Math.cos(latR) * Math.sin(lonR) * cur.dist;
    const z = Math.cos(latR) * Math.cos(lonR) * cur.dist;
    const y = Math.max(MIN_EYE_Y, LOOK_Y + Math.sin(latR) * cur.dist);
    const len = Math.hypot(x, y - LOOK_Y, z);
    out.position = [x, y, z];
    out.dir = [-x / len, (LOOK_Y - y) / len, -z / len];
    out.fov = FOV_ORBIT;
  }

  function droneGoal(input: RigInput, snap: boolean, out: Pose) {
    const { host, center, dt } = input;
    const dx = center[0] - host[0];
    const dy = center[1] - host[1];
    const dz = center[2] - host[2];
    const len = Math.hypot(dx, dy, dz);
    // 編隊の中心の真上や真ん中にいるときは、向きが決まらないので前の向きのままにする
    if (len > 1) {
      const theta = Math.atan2(dx, dz);
      const phi = Math.asin(clamp(dy / len, -1, 1));
      const k = snap ? 1 : 1 - Math.exp(-AIM_RATE * dt);
      const turn = Math.atan2(Math.sin(theta - aim.theta), Math.cos(theta - aim.theta));
      aim.theta += turn * k;
      aim.phi += (phi - aim.phi) * k;
    }
    const k = snap ? 1 : 1 - Math.exp(-LOOK_RATE * dt);
    look.rYaw += (look.yaw - look.rYaw) * k;
    look.rPitch += (look.pitch - look.rPitch) * k;
    look.rFov += (look.fov - look.rFov) * k;
    const theta = aim.theta + look.rYaw;
    const phi = clamp(aim.phi + look.rPitch, -PITCH_MAX, PITCH_MAX);
    out.position = [host[0], host[1], host[2]];
    out.dir = [Math.cos(phi) * Math.sin(theta), Math.sin(phi), Math.cos(phi) * Math.cos(theta)];
    out.fov = look.rFov;
  }

  const goal: Pose = { position: [0, 0, 0], dir: [0, 0, -1], fov: FOV_ORBIT };

  return {
    pose,
    shift,
    setView(w, h) {
      viewW = w;
      viewH = h;
    },
    setInset(next) {
      inset = next;
    },
    drag(dx, dy, m) {
      if (m === 'drone') {
        // 画面の中央で 1px に当たる角度。画角を狭めるほど（拡大するほど）細かく動く
        const perPx = (2 * Math.tan((look.rFov / 2) * RAD)) / viewH;
        look.yaw += dx * perPx * LOOK_GAIN;
        // 上下は、編隊の中心への向きと合わせた角度で止める。編隊の真上や真下にいる機体からも、水平線を見られる
        const pitch = aim.phi + look.pitch + dy * perPx * LOOK_GAIN;
        look.pitch = clamp(pitch, -PITCH_MAX, PITCH_MAX) - aim.phi;
        return;
      }
      user.lon -= dx * DRAG_LON;
      user.returning = false;
      if (m === 'orbit' && dx !== 0) {
        auto.center = auto.lon;
        auto.phase = 0;
      }
      // 効く範囲の外までは溜めない。溜めると、逆へ引いてもしばらく動かない
      if (m === 'fly') {
        const lat = flyLat();
        fly.tilt = clamp(fly.tilt + dy * DRAG_LAT, minLat(cur.dist) - lat, LAT_MAX - lat);
      } else {
        const seat = seatLat();
        user.tilt = clamp(user.tilt + dy * DRAG_LAT, minLat(cur.dist) - seat, LAT_MAX - seat);
      }
    },
    zoom(ratio, m) {
      if (m === 'drone') look.fov = clamp(look.fov * ratio, 35, 110);
      else user.zoom = clamp(user.zoom * ratio, DIST_MIN / baseDist(), 1.5);
    },
    recenter() {
      faceFront();
      user.tilt = 0;
      user.zoom = 1;
      fly.tilt = 0;
      // 何周も見回したあとでも、戻るのは半周まで
      look.rYaw = Math.atan2(Math.sin(look.rYaw), Math.cos(look.rYaw));
      look.yaw = look.pitch = 0;
      look.fov = FOV_DRONE;
    },
    update(input) {
      const before = [...pose.position, ...pose.dir, pose.fov, shift.x, shift.y];
      formation = input.formation;

      const switched = input.mode !== mode;
      const rehosted = input.mode === 'drone' && input.hostId !== hostId;
      if (!fresh && (switched || rehosted)) {
        blend = instant
          ? null
          : { from: { position: [...pose.position], dir: [...pose.dir], fov: pose.fov }, age: 0 };
      }
      if (switched || rehosted) {
        look.yaw = look.pitch = look.rYaw = look.rPitch = 0;
        if (switched) look.fov = look.rFov = FOV_DRONE;
      }
      if (switched && mode === 'fly') {
        faceFront();
        fly.tilt = 0;
        fly.t = 0;
      }
      mode = input.mode;
      hostId = input.hostId;

      if (input.mode === 'drone') droneGoal(input, fresh || switched || rehosted, goal);
      else orbitGoal(input, goal);

      if (blend) {
        blend.age += input.dt;
        const s = minJerk(blend.age / BLEND_SEC);
        const { from } = blend;
        for (let c = 0; c < 3; c++) {
          pose.position[c] = from.position[c]! + (goal.position[c]! - from.position[c]!) * s;
          pose.dir[c] = from.dir[c]! + (goal.dir[c]! - from.dir[c]!) * s;
        }
        const len = Math.hypot(...pose.dir);
        // 正反対の向きへ移る途中では向きが決まらない所があるので、行き先の向きを使う
        if (len < 1e-3) pose.dir = [...goal.dir];
        else pose.dir = pose.dir.map((v) => v / len) as Vec3;
        pose.fov = from.fov + (goal.fov - from.fov) * s;
        if (s >= 1) blend = null;
      } else {
        pose.position = [...goal.position];
        pose.dir = [...goal.dir];
        pose.fov = goal.fov;
      }

      const k = fresh || instant ? 1 : 1 - Math.exp(-INSET_RATE * input.dt);
      shift.x += (inset.right / 2 - shift.x) * k;
      shift.y += (inset.bottom / 2 - shift.y) * k;
      fresh = false;

      const after = [...pose.position, ...pose.dir, pose.fov, shift.x, shift.y];
      return after.some((v, i) => Math.abs(v - before[i]!) > 1e-4);
    },
  };
}
