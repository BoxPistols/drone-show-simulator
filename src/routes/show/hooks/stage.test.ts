import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DRONE_COUNT, FORMATIONS } from '~/lib/formations';
import { type Stage, createStage } from './stage';

const HOST = 41;
const pose = {
  positions: FORMATIONS[0]!.targets,
  colors: new Float32Array(DRONE_COUNT * 3).fill(0.5),
};
const LOOK = { size: 1, glow: true, trails: true };

let stage: Stage;
const camera = new THREE.PerspectiveCamera(75, 1.6, 0.1, 2000);

/** 1 枚描かせて、そのときに場面へ出ている物を調べる */
function drawn(inset: boolean) {
  const found = {
    host: [] as number[],
    other: [] as number[],
    bodies: false,
    trails: false,
    /** 残像の跡のうち、見える明るさのもの */
    streaks: 0,
  };
  const renderer = {
    render(scene: THREE.Scene) {
      for (const child of scene.children) {
        if (!child.visible) continue;
        if (child instanceof THREE.Points) {
          const color = (child as THREE.Points).geometry.getAttribute('color');
          if (color.count > DRONE_COUNT) {
            found.trails = true;
            found.streaks = color.array.filter((v) => v > 0.01).length;
          } else {
            found.host = [...color.array.slice(HOST * 3, HOST * 3 + 3)];
            found.other = [...color.array.slice(0, 3)];
          }
        } else if (child.children.some((c) => c instanceof THREE.InstancedMesh)) {
          found.bodies = true;
        }
      }
    },
  } as unknown as THREE.WebGLRenderer;
  stage.draw(renderer, camera, 900, 0, inset);
  return found;
}

beforeEach(() => {
  stage = createStage(false);
  stage.sync(pose, 0);
  stage.setLook(LOOK);
  camera.position.fromArray(pose.positions, HOST * 3);
});
afterEach(() => stage.dispose());

describe('createStage', () => {
  it('編隊の中心（全機の位置の平均）を求める', () => {
    let height = 0;
    for (let o = 1; o < pose.positions.length; o += 3) height += pose.positions[o]!;
    expect(stage.center.y).toBeCloseTo(height / DRONE_COUNT, 3);
    expect(Math.hypot(stage.center.x, stage.center.z)).toBeLessThan(1);
  });

  it('乗っている機体の灯は、本体の絵では消し、ほかの機体から見た小窓では灯す', () => {
    stage.setHost(HOST);
    expect(drawn(false).host).toEqual([0, 0, 0]);
    expect(drawn(true).host).toEqual([0.5, 0.5, 0.5]);
    expect(drawn(false).other).toEqual([0.5, 0.5, 0.5]);
    // 降りたら元に戻す
    stage.setHost(-1);
    expect(drawn(false).host).toEqual([0.5, 0.5, 0.5]);
  });

  it('近い機体の形は、機体目線の本体の絵にだけ出す', () => {
    expect(drawn(false).bodies).toBe(false);
    stage.setHost(HOST);
    expect(drawn(false).bodies).toBe(true);
    expect(drawn(true).bodies).toBe(false);
  });

  it('軽量モードでは、残像と近い機体の形を描かない', () => {
    stage.setHost(HOST);
    expect(drawn(false)).toMatchObject({ bodies: true, trails: true });
    stage.setQuality('lite');
    expect(drawn(false)).toMatchObject({ bodies: false, trails: false });
    stage.setQuality('mid');
    expect(drawn(false)).toMatchObject({ bodies: true, trails: true });
  });

  it('軽量モードの間に機体が動いても、戻したときに古い位置からの筋を引かない', () => {
    stage.setQuality('lite');
    const moved = { ...pose, positions: pose.positions.map((v) => v + 40) };
    stage.sync(moved, 1 / 60);
    stage.setQuality('high');
    for (let i = 0; i < 30; i++) stage.sync(moved, 1 / 60);
    expect(drawn(false).streaks).toBe(0);
  });
});
