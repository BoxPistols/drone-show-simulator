import * as THREE from 'three';
import { type PipRect, shouldUpdatePip } from '../pip';
import type { PipView } from '../types';
import { FOV_DRONE } from './cameraRig';

/** 1 つの小窓の描画資源 */
interface PipSlot {
  index: number;
  rect: PipRect;
  camera: THREE.PerspectiveCamera;
  target: THREE.WebGLRenderTarget;
  /** 次に必ず描き直す（追加した直後・大きさが変わった直後） */
  dirty: boolean;
  /** 前に向きを決めてから、群れを進めた時間（秒）。Infinity なら、すぐ目標へ向ける */
  since: number;
}

/**
 * 小窓の向きが変わる速さの上限（ラジアン/秒。毎秒 120 度、見た目）。編隊の中心のすぐそばを通る機体は、中心への向きが
 * 一瞬で裏返るので、そこだけ少し遅れて向き直らせる。ふだんは毎秒 30 度ほどしか回らないので、遅れない
 */
const TURN_MAX = (120 * Math.PI) / 180;

export interface PipRenderer {
  /** 小窓で見ている機体（描いている順） */
  readonly indices: readonly number[];
  /** 画面側が決めた一覧を、負荷で許された数まで反映する。変わったら true */
  sync: (views: readonly PipView[], allowed: number, dpr: number) => boolean;
  /**
   * 小窓の絵を描き直す。interval は何回に 1 回描くか（1 なら毎回）、all は間引かずに全部。
   * dt は前回から群れを進めた時間（秒）。止まっているときは Infinity を渡すと、途中を見せずに目標へ向ける
   */
  update: (o: {
    positions: Float32Array;
    center: Readonly<THREE.Vector3>;
    interval: number;
    all: boolean;
    dt: number;
    draw: (camera: THREE.PerspectiveCamera, heightPx: number) => void;
  }) => void;
  /** 小窓の絵を画面の決まった位置へ貼る。viewH は画面の高さ（CSS ピクセル） */
  paste: (viewH: number) => void;
  dispose: () => void;
}

/**
 * 小窓（ほかの機体の目線）を、本体と同じ renderer で描く。
 * 小窓ごとの描画先に（間引くときは数回に 1 回）描いておき、本体を描いたあとに毎回貼る。
 * preserveDrawingBuffer を切っているので、本体を描いたら小窓も必ず貼り直す必要がある。
 *
 * 舞台の材料は自分で画面の値（sRGB）を書くので、描画先には画面の値がそのまま入る。貼るときも変換しない。
 * three に変換を任せると、混ぜ合わせる段階の値が本体と食い違い、小窓だけ光のふちが暗くなる。
 */
export function createPipRenderer(renderer: THREE.WebGLRenderer): PipRenderer {
  const slots: PipSlot[] = [];
  let frame = 0;
  const aim = new THREE.Vector3();
  const before = new THREE.Quaternion();
  const wanted = new THREE.Quaternion();

  const map: THREE.IUniform<THREE.Texture | null> = { value: null };
  const material = new THREE.ShaderMaterial({
    uniforms: { map },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position, 1.0); }',
    fragmentShader:
      'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0); }',
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const sizeOf = (rect: PipRect, dpr: number) => ({
    w: Math.max(1, Math.round(rect.w * dpr)),
    h: Math.max(1, Math.round(rect.h * dpr)),
  });

  return {
    get indices() {
      return slots.map((s) => s.index);
    },
    sync(views, allowed, dpr) {
      const want = views.slice(0, allowed);
      let changed = false;
      while (slots.length > want.length) {
        slots.pop()!.target.dispose();
        changed = true;
      }
      want.forEach((v, k) => {
        const size = sizeOf(v.rect, dpr);
        const slot = slots[k];
        if (!slot) {
          slots.push({
            index: v.index,
            rect: v.rect,
            camera: new THREE.PerspectiveCamera(FOV_DRONE, v.rect.w / v.rect.h, 0.1, 2000),
            // 小窓では機体の形を描かないので、深度は要らない
            target: new THREE.WebGLRenderTarget(size.w, size.h, { depthBuffer: false }),
            dirty: true,
            since: Infinity,
          });
          changed = true;
          return;
        }
        const r = slot.rect;
        const moved = r.x !== v.rect.x || r.y !== v.rect.y || r.w !== v.rect.w || r.h !== v.rect.h;
        const resized = slot.target.width !== size.w || slot.target.height !== size.h;
        if (slot.index === v.index && !moved && !resized) return;
        if (slot.index !== v.index) slot.since = Infinity;
        slot.index = v.index;
        slot.rect = v.rect;
        slot.camera.aspect = v.rect.w / v.rect.h;
        slot.camera.updateProjectionMatrix();
        if (resized) slot.target.setSize(size.w, size.h);
        slot.dirty = true;
        changed = true;
      });
      return changed;
    },
    update({ positions, center, interval, all, dt, draw }) {
      for (const slot of slots) slot.since = all ? Infinity : slot.since + dt;
      const due = slots.filter((s, k) => all || s.dirty || shouldUpdatePip(frame, k, interval));
      frame++;
      for (const slot of due) {
        const { camera, target, index } = slot;
        camera.position.fromArray(positions, index * 3);
        aim.subVectors(center, camera.position);
        const middle = aim.lengthSq() < 1;
        // 編隊の真ん中にいる機体は、前の向きのまま。始めから真ん中にいるときは、街の側を見る
        if (middle) aim.set(0, 0, -1);
        if (!middle || slot.since === Infinity) {
          before.copy(camera.quaternion);
          camera.lookAt(aim.add(camera.position));
          if (slot.since !== Infinity) {
            wanted.copy(camera.quaternion);
            camera.quaternion.copy(before).rotateTowards(wanted, TURN_MAX * slot.since);
          }
        }
        slot.since = 0;
        renderer.setRenderTarget(target);
        draw(camera, target.height);
        slot.dirty = false;
      }
      if (due.length > 0) renderer.setRenderTarget(null);
    },
    paste(viewH) {
      if (slots.length === 0) return;
      renderer.setScissorTest(true);
      for (const { rect, target } of slots) {
        const y = viewH - rect.y - rect.h;
        renderer.setViewport(rect.x, y, rect.w, rect.h);
        renderer.setScissor(rect.x, y, rect.w, rect.h);
        map.value = target.texture;
        renderer.render(scene, flat);
      }
      renderer.setScissorTest(false);
    },
    dispose() {
      for (const slot of slots) slot.target.dispose();
      quad.geometry.dispose();
      material.dispose();
    },
  };
}
