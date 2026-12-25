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

  it('遠くには付けない', () => {
    const bodies = createDroneBodies();
    bodies.update(targets, colors, new THREE.Vector3(0, 6, 320), -1);
    expect(placed(bodies)).toHaveLength(0);
  });
});
