import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { screenValue } from '../scene/glsl';
import { FOV_DRONE, FOV_ORBIT } from './cameraRig';
import { pointScale, ROOT_TO_SCREEN } from './droneLights';

const cameraOf = (fov: number, aspect: number) => {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 2000);
  camera.updateProjectionMatrix();
  return camera;
};

describe('pointScale', () => {
  it('px = 大きさm × pixelScale ÷ 距離m が、実際の投影と一致する', () => {
    const camera = cameraOf(FOV_ORBIT, 1.6);
    const { pixelScale } = pointScale(900, camera);
    // 320m 先で上下に 10m 離れた 2 点
    const y = (v: number) =>
      (new THREE.Vector3(0, v, -320).applyMatrix4(camera.projectionMatrix).y * 900) / 2;
    expect((10 * pixelScale) / 320).toBeCloseTo(y(10) - y(0), 3);
  });

  it('舞台の中心をずらしても、解像度を変えても、画面に占める割合は変わらない', () => {
    const camera = cameraOf(FOV_ORBIT, 1.6);
    const plain = pointScale(900, camera);
    camera.setViewOffset(1440, 900, 170, 40, 1440, 900);
    expect(pointScale(900, camera).pixelScale).toBeCloseTo(plain.pixelScale, 3);
    const half = pointScale(675, camera);
    expect(half.pixelScale / 675).toBeCloseTo(plain.pixelScale / 900, 6);
    expect(half.halo / 675).toBeCloseTo(plain.halo / 900, 6);
  });

  it('小窓では、低い描画先と広い画角の分だけ小さくなる', () => {
    const main = pointScale(900, cameraOf(FOV_ORBIT, 1.6));
    const pip = pointScale(135, cameraOf(FOV_DRONE, 16 / 9));
    const wide = Math.tan((FOV_ORBIT * Math.PI) / 360) / Math.tan((FOV_DRONE * Math.PI) / 360);
    expect(pip.pixelScale / main.pixelScale).toBeCloseTo((135 / 900) * wide, 6);
    expect(pip.maxSize).toBeLessThan(main.maxSize);
  });

  it('縦長の画面では、にじみを幅に合わせて小さくする（編隊が幅に合わせて小さく写るため）', () => {
    const wide = pointScale(844, cameraOf(FOV_ORBIT, 1.6));
    const tall = pointScale(844, cameraOf(FOV_ORBIT, 390 / 844));
    expect(tall.pixelScale).toBeCloseTo(wide.pixelScale, 6);
    expect(tall.halo).toBeLessThan(wide.halo * 0.6);
  });
});

describe('rootToScreen', () => {
  it('灯の色と光の形を別々に 1/2.4 乗しても、画面の値は toScreen と 1 段（1/255）も違わない', () => {
    // シェーダーに書いてある数を、出てくる順に読む。式の一方だけを変えるとここで分かる
    const [bow, gain, lift, joint] = ROOT_TO_SCREEN.match(/\d+\.\d+/g)!.map(Number) as [
      number,
      number,
      number,
      number,
    ];
    const toScreen = (a: number) => (a < joint ? bow * a * a : gain * a - lift);
    for (const light of [0.02, 0.15, 0.5, 1]) {
      for (const shape of [0.0001, 0.001, 0.004, 0.01, 0.05, 0.2, 0.6]) {
        const root = light ** (1 / 2.4) * shape ** (1 / 2.4);
        const apart = Math.abs(toScreen(root) - screenValue(light * shape));
        expect(apart * 255, `${light} × ${shape}`).toBeLessThan(1);
      }
    }
  });
});
