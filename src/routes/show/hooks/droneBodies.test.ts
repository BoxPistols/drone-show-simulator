import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { createDroneBodies } from './droneBodies';

describe('近い機体の形', () => {
  const { targets } = FORMATIONS[0]!;
  const colors = new Float32Array(targets.length).fill(0.5);
  const camera = new THREE.Vector3().fromArray(targets, 42 * 3);

  const placed = (bodies: ReturnType<typeof createDroneBodies>) => {
    const mesh = bodies.group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    return Array.from({ length: mesh.count }, (_, k) => {
      mesh.getMatrixAt(k, m);
      return new THREE.Vector3().setFromMatrixPosition(m).distanceTo(camera);
    });
  };

  it('乗っている機体を除いて、近い順に 20 機だけに付ける', () => {
    const bodies = createDroneBodies();
    bodies.update(targets, colors, camera, 42);
    const got = placed(bodies);
    const all: number[] = [];
    for (let i = 0; i < targets.length / 3; i++) {
      if (i !== 42) all.push(new THREE.Vector3().fromArray(targets, i * 3).distanceTo(camera));
    }
    all.sort((a, b) => a - b);
    expect(got).toHaveLength(20);
    got.forEach((d, k) => expect(d).toBeCloseTo(all[k]!, 4));
  });

  it('入れ替わる境目では大きさが 0 に近く、出入りが目に付かない', () => {
    const bodies = createDroneBodies();
    const mesh = bodies.group.children[0] as THREE.InstancedMesh;
    const m = new THREE.Matrix4();
    const sizes = () =>
      Array.from({ length: mesh.count }, (_, k) => {
        mesh.getMatrixAt(k, m);
        return m.getMaxScaleOnAxis();
      });
    bodies.update(targets, colors, camera, 42);
    expect(sizes()[0]).toBeCloseTo(1, 5);
    // 少しずつ動いても、1 機ごとの大きさは少しずつしか変わらない（形の無い機体は 0 とする）
    const shown = () => {
      const all = new Map<string, number>();
      sizes().forEach((s, k) => {
        mesh.getMatrixAt(k, m);
        all.set(
          new THREE.Vector3()
            .setFromMatrixPosition(m)
            .toArray()
            .map((v) => v.toFixed(2))
            .join(),
          s
        );
      });
      return all;
    };
    const eye = camera.clone();
    let before = shown();
    let most = 0;
    for (let i = 0; i < 200; i++) {
      eye.x += 0.05;
      bodies.update(targets, colors, eye, 42);
      const now = shown();
      for (const id of new Set([...before.keys(), ...now.keys()])) {
        most = Math.max(most, Math.abs((now.get(id) ?? 0) - (before.get(id) ?? 0)));
      }
      before = now;
    }
    expect(most).toBeLessThan(0.12);
  });

  it('遠くには付けない', () => {
    const bodies = createDroneBodies();
    bodies.update(targets, colors, new THREE.Vector3(0, 6, 320), -1);
    expect(placed(bodies)).toHaveLength(0);
  });
});
