import * as THREE from 'three';
import { DRONE_COUNT } from '~/lib/formations';
import { LIGHT_BLENDING, ROOT_TO_SCREEN, type PointScale } from './droneLights';

/**
 * 残像。機体の通った跡を、丸い光の列で残して消していく。
 *
 * 描画のたびではなく、決まった間隔（STEP）ごとの位置を記録する。描画の間隔がそれより長いときは
 * 前後の位置の間を埋めるので、端末の速さで尾の長さが変わらない。止まっている機体は跡を残さない。
 * 時間は、群れを進めた時間（1 倍より速い再生では、その倍率を掛けたもの）で数える。10 倍の速さでも尾の形は変わらない
 */

/** 残す位置の数と、その間隔（秒）。掛けた 0.96 秒が尾の長さになる */
const SLOTS = 16;
const STEP = 0.06;
/** 跡の直径（m）。灯より少し小さい */
const SIZE = 0.7;
/** この速さ（m/s）から跡が見え始め、もう一方で最も明るくなる */
const SLOW = 1.2;
const FAST = 7;

const VERTEX = /* glsl */ `
attribute float slot;
uniform float newest; // いちばん新しい記録の場所
uniform float since; // それを記録してから経った時間（STEP を 1 とする）
uniform float pixelScale;
uniform float maxSize;
uniform float sizeScale;
varying vec3 vRoot; // 跡の色（明るさの 1/2.4 乗）

void main() {
  float age = (mod(newest - slot, ${SLOTS.toFixed(1)}) + since) / ${SLOTS.toFixed(1)};
  float left = 1.0 - age;
  if (left <= 0.0 || color.r + color.g + color.b < 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    return;
  }
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // 古いほど細く、暗く
  float px = ${SIZE.toFixed(2)} * sizeScale * (0.45 + 0.55 * left) * pixelScale / max(-mv.z, 0.1) * 1.8;
  float size = clamp(px, 2.0, maxSize * 0.4);
  float thin = min(1.0, px / size);
  vRoot = pow(color * (left * left * 0.6 * thin * thin), vec3(1.0 / 2.4));
  gl_PointSize = size;
}
`;

// 中心から縁へ、明るさが (1 - r²) の 2.4 乗で弱まる丸（見た目）。2.4 乗なので、画素ごとのべき乗が要らない
const FRAGMENT = /* glsl */ `
varying vec3 vRoot;
${ROOT_TO_SCREEN}
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  gl_FragColor = vec4(rootToScreen(vRoot * max(1.0 - dot(p, p), 0.0)), 1.0);
}
`;

export interface Trails {
  readonly points: THREE.Points;
  /**
   * 機体が elapsed 秒（群れを進めた時間）かけて、前回の位置から positions へ動いたことを記録する。
   * skip は乗っている機体（-1 なら無し）。自分の跡はカメラのすぐ後ろに並んで視界をふさぐので残さない
   */
  record: (positions: Float32Array, colors: Float32Array, elapsed: number, skip: number) => void;
  /** 跡を全部消し、positions から記録し直す */
  restart: (positions: Float32Array) => void;
  setScale: (scale: PointScale) => void;
  setSize: (size: number) => void;
  dispose: () => void;
}

export function createTrails(): Trails {
  const n = DRONE_COUNT * 3;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(n * SLOTS), 3);
  const color = new THREE.BufferAttribute(new Float32Array(n * SLOTS), 3);
  position.setUsage(THREE.DynamicDrawUsage);
  color.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  geometry.setAttribute('color', color);
  const slots = Float32Array.from({ length: DRONE_COUNT * SLOTS }, (_, i) =>
    Math.floor(i / DRONE_COUNT)
  );
  geometry.setAttribute('slot', new THREE.BufferAttribute(slots, 1));

  const uniforms = {
    newest: { value: 0 },
    since: { value: 0 },
    pixelScale: { value: 1000 },
    maxSize: { value: 60 },
    sizeScale: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    vertexColors: true,
    ...LIGHT_BLENDING,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;

  const last = new Float32Array(n);
  /** 記録の時計（STEP を 1 とする）。記録 k は時刻 k に取り、場所 k % SLOTS に置く */
  let clock = 0;

  return {
    points,
    record(now, light, elapsed, skip) {
      if (elapsed <= 0) return;
      const from = clock;
      clock += elapsed / STEP;
      // 1 回に尾の長さより長く進んだら、消える分は書かない
      const first = Math.max(Math.floor(from) + 1, Math.floor(clock) - SLOTS + 1);
      for (let k = first; k <= clock; k++) {
        const f = (k - from) / (clock - from);
        const base = (k % SLOTS) * n;
        for (let o = 0; o < n; o += 3) {
          const dx = now[o]! - last[o]!;
          const dy = now[o + 1]! - last[o + 1]!;
          const dz = now[o + 2]! - last[o + 2]!;
          const speed = Math.hypot(dx, dy, dz) / elapsed;
          const seen = Math.max(0, Math.min(1, (speed - SLOW) / (FAST - SLOW)));
          position.array[base + o] = last[o]! + dx * f;
          position.array[base + o + 1] = last[o + 1]! + dy * f;
          position.array[base + o + 2] = last[o + 2]! + dz * f;
          for (let c = 0; c < 3; c++) color.array[base + o + c] = light[o + c]! * seen;
        }
        if (skip >= 0) color.array.fill(0, base + skip * 3, base + skip * 3 + 3);
        position.needsUpdate = true;
        color.needsUpdate = true;
      }
      last.set(now);
      uniforms.newest.value = Math.floor(clock) % SLOTS;
      uniforms.since.value = clock - Math.floor(clock);
    },
    restart(now) {
      color.array.fill(0);
      color.needsUpdate = true;
      last.set(now);
    },
    setScale(s) {
      uniforms.pixelScale.value = s.pixelScale;
      uniforms.maxSize.value = s.maxSize;
    },
    setSize(size) {
      uniforms.sizeScale.value = size;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
