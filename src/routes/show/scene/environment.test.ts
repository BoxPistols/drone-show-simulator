import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEnvironment, type SceneEnvironment } from './environment';

const COUNT = 8;
let positions: THREE.BufferAttribute;
let colors: THREE.BufferAttribute;
let env: SceneEnvironment;
const make = (reducedMotion = false) =>
  createEnvironment({ positions, colors, count: COUNT, reducedMotion });

type Layer = THREE.Object3D & { geometry: THREE.BufferGeometry; material: THREE.ShaderMaterial };
const layers = () => env.group.children as Layer[];
const uniform = (name: string) =>
  layers()
    .map((l) => l.material.uniforms[name])
    .find((u) => u !== undefined)!;

/** 描画の呼び出しだけを記録する、WebGL を使わない代わりの renderer */
function fakeRenderer({ half = true, width = 1440, height = 900 } = {}) {
  const state = { target: null as unknown, clear: new THREE.Color(0x123456), alpha: 0.5 };
  const calls: { target: unknown; children: number }[] = [];
  const renderer = {
    autoClear: false,
    extensions: { has: (name: string) => half && name === 'EXT_color_buffer_float' },
    getDrawingBufferSize: (v: THREE.Vector2) => v.set(width, height),
    getRenderTarget: () => state.target,
    setRenderTarget: (t: unknown) => void (state.target = t),
    getClearColor: (c: THREE.Color) => c.copy(state.clear),
    getClearAlpha: () => state.alpha,
    setClearColor: (c: THREE.ColorRepresentation, a = 1) => {
      state.clear.set(c);
      state.alpha = a;
    },
    render: (scene: THREE.Scene) =>
      void calls.push({ target: state.target, children: scene.children.length }),
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, state, calls };
}

/** 空と海の層の onBeforeRender を、本体の描画と同じ形で呼ぶ */
function beforeRender(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
  const backdrop = layers()[0]!;
  backdrop.onBeforeRender(
    renderer,
    new THREE.Scene(),
    camera,
    backdrop.geometry,
    backdrop.material,
    env.group
  );
}

const camera = new THREE.PerspectiveCamera(45, 1.6, 0.1, 2000);
const look = (y: number, z: number, at: [number, number, number]) => {
  camera.position.set(0, y, z);
  camera.lookAt(...at);
  camera.updateMatrixWorld();
};

beforeEach(() => {
  positions = new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3);
  colors = new THREE.BufferAttribute(new Float32Array(COUNT * 3).fill(1), 3);
  env = make();
  look(6, 320, [0, 45, 0]);
});
afterEach(() => env.dispose());

describe('createEnvironment', () => {
  it('draws every layer before the drones, without depth', () => {
    expect(layers().length).toBeLessThanOrEqual(5);
    layers().forEach((l, i, all) => {
      expect(l.renderOrder).toBeLessThan(0);
      if (i > 0) expect(l.renderOrder).toBeGreaterThan(all[i - 1]!.renderOrder);
      expect(l.material.depthTest).toBe(false);
      expect(l.material.depthWrite).toBe(false);
      // 透明な層（機体）より先に描かれる側の列に入れる
      expect(l.material.transparent).toBe(false);
      expect(l.frustumCulled).toBe(false);
    });
  });

  it('writes sRGB by itself in every material', () => {
    for (const l of layers()) {
      expect(l.material.fragmentShader).toContain('toScreen(');
      expect(l.material.fragmentShader).not.toContain('colorspace_fragment');
      expect(l.material.fragmentShader).not.toContain('tonemapping_fragment');
    }
  });

  it('blends the outline of the city without making the picture transparent', () => {
    const [, , skyline] = layers();
    expect(skyline!.material.blending).toBe(THREE.CustomBlending);
    expect(skyline!.material.blendSrcAlpha).toBe(THREE.ZeroFactor);
    expect(skyline!.material.blendDstAlpha).toBe(THREE.OneFactor);
  });

  it('lights the walls with the sky, more at dawn than at night', () => {
    const light = (key: 'night' | 'twilight' | 'dawn') => {
      env.setSky(key);
      return (uniform('uAmbient').value as THREE.Vector3).length();
    };
    const [night, twilight, dawn] = [light('night'), light('twilight'), light('dawn')];
    expect(night).toBeGreaterThan(0);
    expect(twilight).toBeGreaterThan(night);
    expect(dawn).toBeGreaterThan(twilight);
    // 壁は、機体の光（1）よりずっと暗い
    expect(dawn).toBeLessThan(0.1);
  });

  it('moves only with the given time', () => {
    env.update(7, camera);
    expect(uniform('uTime').value).toBe(7);
    env.update(7, camera);
    expect(uniform('uTime').value).toBe(7);
  });

  it('stands still with reduced motion', () => {
    env.dispose();
    env = make(true);
    env.update(7, camera);
    expect(uniform('uTime').value).toBe(0);
    expect(uniform('uBlink').value).toBe(0);
    expect(uniform('uTwinkle').value).toBe(0);
  });

  it('switches the sky and reuses a table it already made', () => {
    const night = uniform('tSky').value as unknown;
    env.setSky('twilight');
    expect(uniform('tSky').value).not.toBe(night);
    env.setSky('night');
    expect(uniform('tSky').value).toBe(night);
  });

  it('passes the point scale to the layers as the angle of one pixel', () => {
    env.setPoints({ pixelScale: 1000, maxSize: 40 });
    expect(uniform('uPixel').value).toBeCloseTo(0.001, 9);
    expect(uniform('uMaxSize').value).toBe(40);
  });

  it('multiplies the glow color by its strength', () => {
    env.setGlow(0.2, 0.4, 0.6, 0.5);
    expect((uniform('uGlow').value as THREE.Vector3).toArray()).toEqual([0.1, 0.2, 0.3]);
  });
});

describe('reflections', () => {
  it('renders one small extra pass and puts the renderer back', () => {
    const { renderer, state, calls } = fakeRenderer();
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.children).toBe(2);
    const { width, height } = calls[0]!.target as THREE.WebGLRenderTarget;
    expect(width * height).toBeLessThan((1440 * 900) / 10);
    expect(state.target).toBeNull();
    expect(state.clear.getHex()).toBe(0x123456);
    expect(state.alpha).toBe(0.5);
    expect(renderer.autoClear).toBe(false);
    expect(uniform('uMirror').value).toBe(1);
  });

  it('keeps the same detail per angle on a tall screen, so that a phone draws fewer pixels', () => {
    const size = (width: number, height: number) => {
      const { renderer, calls } = fakeRenderer({ width, height });
      beforeRender(renderer, camera);
      const target = calls[0]!.target as THREE.WebGLRenderTarget;
      return [target.width / (width / height), target.height] as const;
    };
    const [wide, wideRows] = size(1440, 900);
    const [tall, tallRows] = size(390, 844);
    expect(tallRows).toBe(wideRows);
    expect(tall / wide).toBeCloseTo(1, 1);
  });

  it.each(['high', 'mid'] as const)('is on in %s', (q) => {
    const { renderer, calls } = fakeRenderer();
    env.setQuality(q);
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(1);
  });

  it('is off in lite, and lite also stops the waves and drops half of the stars', () => {
    const { renderer, calls } = fakeRenderer();
    const stars = layers()[1]!;
    const all = stars.geometry.drawRange.count;
    env.setQuality('lite');
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(0);
    expect(uniform('uMirror').value).toBe(0);
    expect(uniform('uWaves').value).toBe(0);
    expect(stars.geometry.drawRange.count).toBe(all / 2);
  });

  it('is off while an inset is drawn', () => {
    const { renderer, calls } = fakeRenderer();
    env.setInset(true);
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(0);
    expect(uniform('uMirror').value).toBe(0);
    env.setInset(false);
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(1);
  });

  it('falls back to a plain sea without float render targets', () => {
    const { renderer, calls } = fakeRenderer({ half: false });
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(0);
    expect(uniform('uMirror').value).toBe(0);
  });

  it('is skipped when the sea is out of view', () => {
    const { renderer, calls } = fakeRenderer();
    look(6, 320, [0, 400, 0]);
    beforeRender(renderer, camera);
    expect(calls).toHaveLength(0);
  });

  it('leaves the buffers of the drones alone when disposed', () => {
    const gone = vi.fn();
    positions.array[0] = 5;
    env.group.traverse((o) => (o as Partial<Layer>).geometry?.addEventListener('dispose', gone));
    env.dispose();
    expect(gone).toHaveBeenCalledTimes(layers().length);
    expect(positions.array[0]).toBe(5);
  });
});
