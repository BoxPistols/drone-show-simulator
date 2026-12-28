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
  flockDistance,
  seatHorizon,
} from './cameraRig';
import { createFlock, formationAt } from './flock';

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

describe('seatHorizon', () => {
  it.each([
    [1440, 900, { right: 0, bottom: 80 }],
    [1440, 900, { right: 340, bottom: 80 }],
    [390, 844, { right: 0, bottom: 132 }],
  ])('%i×%i で、実際のカメラから見える水平線の高さと同じになる', (w, h, inset) => {
    const rig = createCameraRig(w, h, { mode: 'orbit', formation: 0, inset }, false);
    rig.update({ ...base, dt: 0 });
    const { dir, fov } = rig.pose;
    const rise = dir[1] / Math.hypot(dir[0], dir[2]) / Math.tan((fov / 2) * (Math.PI / 180));
    expect(seatHorizon(w, h, inset)).toBeCloseTo((1 + rise) / 2 - rig.shift.y / h, 3);
  });
});

describe('編隊の収まり', () => {
  const PHONE = { w: 390, h: 844, inset: { right: 0, bottom: 132 } };

  it('形になっている間は、全機を入れるために既定の距離から下がることはない', () => {
    for (const [w, h, bottom] of [
      [390, 844, 132],
      [844, 390, 64],
      [1440, 900, 80],
    ] as const) {
      const inset = { right: 0, bottom };
      for (const f of FORMATIONS) {
        const need = flockDistance(f.targets, w, h, inset);
        expect(need, `${f.id} ${w}×${h}`).toBeLessThanOrEqual(fitDistance(w, h, inset));
      }
    }
  });

  /** from 番の演目から次の演目へ移る間に、いちばん端の機体が画面の横のどこまで行くか（1 = 端） */
  const widest = (from: number, instant: boolean) => {
    const { w, h, inset } = PHONE;
    const to = (from + 1) % FORMATIONS.length;
    const start = FORMATIONS[from]!.start + FORMATIONS[from]!.dur - 6;
    const flock = createFlock(start, 'formation', false);
    const rig = createCameraRig(w, h, { mode: 'orbit', formation: from, inset }, instant);
    const camera = new THREE.PerspectiveCamera(FOV_ORBIT, w / h, 0.1, 2000);
    const at = new THREE.Vector3();
    let most = 0;
    for (let k = 0; k < 13 * 20; k++) {
      const t = (start + k / 20) % (FORMATIONS[8]!.start + FORMATIONS[8]!.dur);
      flock.update(t, 1 / 20);
      const formation = formationAt(t);
      expect([from, to]).toContain(formation);
      rig.update({ ...base, dt: 1 / 20, rotate: true, formation, flock: flock.positions });
      const { position, dir } = rig.pose;
      camera.position.set(...position);
      camera.lookAt(at.set(...dir).add(camera.position));
      camera.updateMatrixWorld();
      for (let o = 0; o < flock.positions.length; o += 3) {
        most = Math.max(most, Math.abs(at.fromArray(flock.positions, o).project(camera).x));
      }
    }
    return most;
  };

  it('携帯の縦長の画面で、群れが広がる切り替えの間も、横に切れない', () => {
    for (const id of ['torus', 'cube', 'heart', 'galaxy']) {
      const from = FORMATIONS.findIndex((f) => f.id === id);
      expect(widest(from, false), id).toBeLessThan(1);
    }
  });

  it('「動きを減らす」設定では、切り替えの間もカメラを動かさない', () => {
    const rig = makeRig({ w: 390, h: 844, instant: true });
    run(rig, 1, 60);
    const wide = new Float32Array([110, 60, 0]);
    run(rig, 3, 60, { flock: wide });
    expect(rig.update({ ...base, flock: wide })).toBe(false);
  });

  it('広がりに合わせて下がったあと、群れが止まったら動きも止まる', () => {
    const rig = makeRig({ w: 390, h: 844 });
    run(rig, 1, 60);
    const near = Math.hypot(...rig.pose.position);
    run(rig, 2, 60, { flock: new Float32Array([110, 60, 0]) });
    expect(Math.hypot(...rig.pose.position)).toBeGreaterThan(near * 1.2);
    run(rig, 3, 60, { playing: false });
    expect(rig.update({ ...base, playing: false })).toBe(false);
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

describe('動かせる範囲の端', () => {
  const distance = (rig: ReturnType<typeof makeRig>) => {
    const [x, y, z] = rig.pose.position;
    return Math.hypot(x, y - LOOK_Y, z);
  };

  it.each([
    [1440, 900],
    [390, 844],
    [3440, 600],
  ])('%i×%i で、いちばん近づいたあとも、1 目盛り戻せばすぐ離れる', (w, h) => {
    const rig = makeRig({ w, h });
    for (let i = 0; i < 60; i++) rig.zoom(0.9, 'orbit');
    run(rig, 3, 60);
    const near = distance(rig);
    rig.zoom(1.1, 'orbit');
    run(rig, 3, 60);
    expect(distance(rig)).toBeGreaterThan(near * 1.08);
  });

  it('一周する視点で上へ引き続けたあとも、下へ引けばすぐ上がる', () => {
    const rig = makeRig();
    run(rig, 1, 60, { mode: 'fly' });
    for (let i = 0; i < 20; i++) rig.drag(0, -40, 'fly');
    run(rig, 1, 60, { mode: 'fly' });
    const low = rig.pose.position[1];
    rig.drag(0, 40, 'fly');
    run(rig, 1, 60, { mode: 'fly' });
    expect(rig.pose.position[1]).toBeGreaterThan(low + 20);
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

  it('演目が変わると、新しい正面から見せ直す', () => {
    const rig = makeRig();
    run(rig, 18, 60, { rotate: true });
    expect(azimuth(rig)).toBeGreaterThan(30);
    run(rig, 6, 60, { rotate: true, formation: BEAR });
    expect(Math.abs(azimuth(rig))).toBeLessThan(15);
  });

  it('自分で選んだ向きは、演目が変わっても保ち、そこを中心に往復する', () => {
    const rig = makeRig();
    run(rig, 10, 60, { rotate: true });
    rig.drag(400, 0, 'orbit'); // 100 度
    run(rig, 1, 60, { rotate: true, held: true });
    const chosen = azimuth(rig);
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < 60 * 80; i++) {
      const formation = i < 600 ? 0 : i < 2400 ? 1 : BEAR;
      rig.update({ ...base, rotate: true, formation });
      lo = Math.min(lo, azimuth(rig));
      hi = Math.max(hi, azimuth(rig));
    }
    expect(hi - chosen).toBeGreaterThan(20);
    expect(hi - chosen).toBeLessThan(25.5);
    expect(chosen - lo).toBeGreaterThan(20);
    expect(chosen - lo).toBeLessThan(25.5);
  });

  it('既定の構図へ戻すと、近い回り方で正面へ寄り、そこからまた往復する', () => {
    for (const rotate of [true, false]) {
      const rig = makeRig({ formation: BEAR });
      rig.drag(-800, 90, 'orbit'); // 200 度と、見下ろし
      rig.zoom(0.5, 'orbit');
      run(rig, 2, 60, { rotate, formation: BEAR });
      const turned = azimuth(rig);
      expect(Math.abs(turned)).toBeGreaterThan(130);
      rig.recenter();
      rig.update({ ...base, rotate, formation: BEAR });
      expect(Math.abs(azimuth(rig))).toBeGreaterThan(Math.abs(turned) - 15); // 飛ばない
      run(rig, 8, 60, { rotate, formation: BEAR });
      expect(Math.abs(azimuth(rig))).toBeLessThan(rotate ? 20 : 0.5);
      expect(rig.pose.position[1]).toBeCloseTo(EYE_Y, 0);
      expect(Math.hypot(...rig.pose.position)).toBeGreaterThan(300);
    }
  });

  it('一周する視点から観客席へ戻ると、選んであった向きではなく正面へ戻る', () => {
    const rig = makeRig({ formation: BEAR });
    rig.drag(300, 0, 'orbit');
    run(rig, 2, 60, { rotate: true, formation: BEAR });
    run(rig, 12, 60, { mode: 'fly', formation: BEAR });
    run(rig, 9, 60, { rotate: true, formation: BEAR });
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

  it.each([
    ['真上', 130, -1],
    ['真下', 5, 1],
  ])('編隊の中心の%sにいる機体からも、水平線を見られる', (_, y, pull) => {
    const rig = makeRig({ instant: true });
    const over = { ...riding, host: [0, y, 0.5] as const };
    run(rig, 1, 60, over);
    expect(Math.abs(rig.pose.dir[1])).toBeGreaterThan(0.95);
    // 真上にいる機体は見下ろしているので、景色を下げて（上向きに）見上げる
    for (let i = 0; i < 40; i++) rig.drag(0, -40 * pull, 'drone');
    run(rig, 1, 60, over);
    expect(rig.pose.dir[1] * -pull).toBeGreaterThan(0.9);
  });

  it('何周も見回したあとに戻しても、巻き戻るのは半周まで', () => {
    const rig = makeRig({ instant: true });
    run(rig, 1, 60, riding);
    const front = [...rig.pose.dir];
    for (let i = 0; i < 80; i++) {
      rig.drag(120, 0, 'drone');
      rig.update({ ...base, ...riding });
    }
    run(rig, 1, 60, riding);
    rig.recenter();
    let turned = 0;
    let before = Math.atan2(rig.pose.dir[0], rig.pose.dir[2]);
    for (let i = 0; i < 120; i++) {
      rig.update({ ...base, ...riding });
      const now = Math.atan2(rig.pose.dir[0], rig.pose.dir[2]);
      turned += Math.abs(Math.atan2(Math.sin(now - before), Math.cos(now - before)));
      before = now;
    }
    expect(turned).toBeLessThan(Math.PI + 0.01);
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
