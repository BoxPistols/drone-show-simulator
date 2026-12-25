import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import {
  BASE_DIST,
  EYE_Y,
  FOV_DRONE,
  FOV_ORBIT,
  LOOK_Y,
  MIN_EYE_Y,
  type RigInput,
  createCameraRig,
  fitDistance,
} from './cameraRig';

const NO_INSET = { right: 0, bottom: 0 };
const BEAR = FORMATIONS.findIndex((f) => f.id === 'bear');

const base: RigInput = {
  mode: 'orbit',
  rotate: false,
  playing: true,
  held: false,
  formation: 0,
  hostId: -1,
  host: [0, 60, 0],
  center: [0, 60, 0],
  dt: 1 / 60,
};

function makeRig(
  over: Partial<{ w: number; h: number; instant: boolean; formation: number }> = {}
) {
  const { w = 1440, h = 900, instant = false, formation = 0 } = over;
  return createCameraRig(w, h, { mode: 'orbit', formation, inset: NO_INSET }, instant);
}

/** seconds 秒ぶん、fps 回/秒で進める */
function run(rig: ReturnType<typeof makeRig>, seconds: number, fps: number, over = {}) {
  for (let i = 0; i < Math.round(seconds * fps); i++) rig.update({ ...base, ...over, dt: 1 / fps });
}

/** 注視点から見たカメラの方位（度）。0 が観客席の正面（+z） */
const azimuth = (rig: ReturnType<typeof makeRig>) =>
  (Math.atan2(rig.pose.position[0], rig.pose.position[2]) * 180) / Math.PI;

describe('既定の構図', () => {
  it('岸壁の高さから、320m 離れて編隊を見上げる', () => {
    const rig = makeRig({ formation: BEAR });
    rig.update({ ...base, formation: BEAR });
    const [x, y, z] = rig.pose.position;
    expect(y).toBeCloseTo(EYE_Y, 1);
    expect(Math.hypot(x, y - LOOK_Y, z)).toBeCloseTo(BASE_DIST, 1);
    expect(z).toBeGreaterThan(300);
    expect(rig.pose.fov).toBe(FOV_ORBIT);
  });

  it('熊と心臓は、真正面から見せる', () => {
    for (const id of ['bear', 'heart']) {
      const formation = FORMATIONS.findIndex((f) => f.id === id);
      const rig = makeRig({ formation });
      rig.update({ ...base, formation });
      expect(azimuth(rig)).toBeCloseTo(0, 5);
    }
  });
});

describe('fitDistance', () => {
  /** 半径 75m の編隊が、距離 d で横に収まるか（縦横比 aspect） */
  const fits = (w: number, h: number, d: number) => {
    const half = Math.atan(Math.tan((FOV_ORBIT / 2) * (Math.PI / 180)) * (w / h));
    return d * Math.sin(half) >= 75 - 0.01;
  };

  it('横長の画面では既定の距離のまま', () => {
    expect(fitDistance(1440, 900, NO_INSET)).toBe(BASE_DIST);
  });

  it.each([
    [390, 844],
    [375, 667],
    [820, 1180],
  ])('%i×%i の縦長の画面でも、編隊が横に切れない', (w, h) => {
    expect(fits(w, h, fitDistance(w, h, NO_INSET))).toBe(true);
  });

  it('右や下が隠れたら、残りの広さに収まるまで離れる', () => {
    expect(fitDistance(700, 900, { right: 340, bottom: 0 })).toBeGreaterThan(
      fitDistance(700, 900, NO_INSET)
    );
    expect(fitDistance(390, 844, { right: 0, bottom: 420 })).toBeGreaterThan(
      fitDistance(390, 844, NO_INSET)
    );
  });
});

describe('ドラッグの向き', () => {
  /** 点が画面のどこに写るか（CSS ピクセル。右と下が正） */
  const onScreen = (rig: ReturnType<typeof makeRig>, at: readonly [number, number, number]) => {
    const { position, dir, fov } = rig.pose;
    const camera = new THREE.PerspectiveCamera(fov, 1440 / 900, 0.1, 2000);
    camera.position.set(...position);
    camera.lookAt(new THREE.Vector3(...dir).add(camera.position));
    camera.updateMatrixWorld();
    const p = new THREE.Vector3(...at).project(camera);
    return { x: p.x * 720, y: -p.y * 450 };
  };

  it('観客視点では、編隊の手前側が指についてくる', () => {
    const rig = makeRig({ instant: true });
    run(rig, 1, 60);
    const near = [0, 60, 70] as const;
    const before = onScreen(rig, near);
    rig.drag(100, 0, 'orbit');
    run(rig, 2, 60);
    const dx = onScreen(rig, near).x - before.x;
    expect(dx).toBeGreaterThan(70);
    expect(dx).toBeLessThan(180);
  });

  it('下へ引くとカメラが上がり、上へ引くと水面の手前まで下がる', () => {
    const rig = makeRig({ instant: true });
    rig.drag(0, 100, 'orbit');
    run(rig, 2, 60);
    expect(rig.pose.position[1]).toBeGreaterThan(80);
    rig.drag(0, -300, 'orbit');
    run(rig, 2, 60);
    expect(rig.pose.position[1]).toBeCloseTo(MIN_EYE_Y, 1);
  });

  it('機体目線では、景色が指の向きへ動き、拡大しているときも指の動きに見合う', () => {
    const riding = { mode: 'drone' as const, hostId: 7, host: [0, 60, 200] as const };
    const far = [0, 60, -1500] as const;
    for (const zoom of [1, 0.5]) {
      const rig = makeRig({ instant: true });
      run(rig, 1, 60, riding);
      rig.zoom(zoom, 'drone');
      run(rig, 1, 60, riding);
      const before = onScreen(rig, far);
      rig.drag(60, 40, 'drone');
      run(rig, 1, 60, riding);
      const after = onScreen(rig, far);
      expect((after.x - before.x) / 60).toBeGreaterThan(1.4);
      expect((after.x - before.x) / 60).toBeLessThan(1.8);
      expect((after.y - before.y) / 40).toBeGreaterThan(1.4);
      expect((after.y - before.y) / 40).toBeLessThan(1.8);
    }
  });
});

describe('水面', () => {
  it('どれだけ下へ回しても、近づいても、海面の下に入らない', () => {
    const rig = makeRig();
    for (let i = 0; i < 40; i++) {
      rig.drag(0, -400, 'orbit');
      rig.zoom(i % 2 ? 1.6 : 0.6, 'orbit');
      run(rig, 0.3, 60);
      expect(rig.pose.position[1]).toBeGreaterThanOrEqual(MIN_EYE_Y - 1e-6);
    }
  });

  it('一周する視点でも、海面の上だけを回る', () => {
    const rig = makeRig();
    let low = Infinity;
    for (let i = 0; i < 60 * 90; i++) {
      rig.update({ ...base, mode: 'fly' });
      low = Math.min(low, rig.pose.position[1]);
    }
    expect(low).toBeGreaterThan(MIN_EYE_Y);
  });
});

describe('自動の往復', () => {
  it('正面を中心に、左右 25 度までしか振れない', () => {
    const rig = makeRig({ formation: BEAR });
    let most = 0;
    for (let i = 0; i < 60 * 150; i++) {
      rig.update({ ...base, rotate: true, formation: BEAR });
      most = Math.max(most, Math.abs(azimuth(rig)));
    }
    expect(most).toBeGreaterThan(20);
    expect(most).toBeLessThan(25.5);
  });

  it('描画の回数が違っても、同じ時間なら同じ所にいる', () => {
    const at = (fps: number) => {
      const rig = makeRig();
      run(rig, 8, fps, { rotate: true });
      run(rig, 3, fps, { rotate: true, formation: BEAR });
      return azimuth(rig);
    };
    expect(at(30)).toBeCloseTo(at(120), 0);
    expect(at(144)).toBeCloseTo(at(60), 0);
  });

  it('演目が変わると、回しておいた向きから新しい正面へ戻る', () => {
    const rig = makeRig();
    rig.drag(600, 0, 'orbit'); // 150 度
    run(rig, 2, 60, { rotate: true });
    expect(Math.abs(azimuth(rig))).toBeGreaterThan(100);
    run(rig, 7, 60, { rotate: true, formation: BEAR });
    expect(Math.abs(azimuth(rig))).toBeLessThan(25);
  });

  it('自動回転を切っていれば、演目が変わっても向きを保つ', () => {
    const rig = makeRig();
    rig.drag(200, 0, 'orbit');
    run(rig, 2, 60);
    const before = azimuth(rig);
    run(rig, 7, 60, { formation: BEAR });
    expect(azimuth(rig)).toBeCloseTo(before, 1);
  });

  it('一時停止中は動かず、止まったら変化なしを返す', () => {
    const rig = makeRig();
    run(rig, 3, 60, { rotate: true });
    run(rig, 5, 60, { rotate: true, playing: false });
    expect(rig.update({ ...base, rotate: true, playing: false })).toBe(false);
  });
});

describe('機体目線', () => {
  const host = [30, 80, 20] as const;
  const riding = { mode: 'drone' as const, hostId: 7, host, center: [0, 60, 0] as const };

  it('切り替えは少しかけて近づき、着いたら機体の位置に固定して編隊の中心を見る', () => {
    const rig = makeRig();
    rig.update(base);
    rig.update({ ...base, ...riding });
    expect(rig.pose.position[2]).toBeGreaterThan(200);
    run(rig, 2, 60, riding);
    expect(rig.pose.position).toEqual([...host]);
    expect(rig.pose.fov).toBeCloseTo(FOV_DRONE, 3);
    const toCenter = [-30, -20, -20].map((v) => v / Math.hypot(30, 20, 20));
    rig.pose.dir.forEach((v, i) => expect(v).toBeCloseTo(toCenter[i]!, 3));
  });

  it('乗っている機体が動いても、遅れずに付いていく', () => {
    const rig = makeRig({ instant: true });
    run(rig, 0.1, 60, riding);
    rig.update({ ...base, ...riding, host: [34, 82, 25] });
    expect(rig.pose.position).toEqual([34, 82, 25]);
  });

  it('ドラッグで見回せて、別の機体に乗り換えると正面に戻る', () => {
    const rig = makeRig({ instant: true });
    run(rig, 1, 60, riding);
    const front = [...rig.pose.dir];
    rig.drag(300, 0, 'drone');
    run(rig, 1, 60, riding);
    expect(rig.pose.dir[0]).not.toBeCloseTo(front[0]!, 1);
    run(rig, 1, 60, { ...riding, hostId: 8 });
    rig.pose.dir.forEach((v, i) => expect(v).toBeCloseTo(front[i]!, 3));
  });

  it('拡大で変わる画角は 35〜110 度に収まる', () => {
    const rig = makeRig({ instant: true });
    run(rig, 1, 60, riding);
    for (let i = 0; i < 30; i++) rig.zoom(0.8, 'drone');
    run(rig, 2, 60, riding);
    expect(rig.pose.fov).toBeCloseTo(35, 1);
    for (let i = 0; i < 30; i++) rig.zoom(1.3, 'drone');
    run(rig, 2, 60, riding);
    expect(rig.pose.fov).toBeCloseTo(110, 1);
  });
});

describe('表示領域のずれ', () => {
  it('隠れた幅の半分だけ中心をずらし、少しかけて動く', () => {
    const rig = makeRig();
    rig.update(base);
    rig.setInset({ right: 340, bottom: 80 });
    rig.update(base);
    expect(rig.shift.x).toBeGreaterThan(0);
    expect(rig.shift.x).toBeLessThan(80);
    run(rig, 2, 60);
    expect(rig.shift.x).toBeCloseTo(170, 1);
    expect(rig.shift.y).toBeCloseTo(40, 1);
  });

  it('「動きを減らす」設定では、すぐに切り替える', () => {
    const rig = makeRig({ instant: true });
    rig.update(base);
    rig.setInset({ right: 340, bottom: 80 });
    rig.update(base);
    expect(rig.shift).toEqual({ x: 170, y: 40 });
  });
});
