import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DRONE_COUNT } from '~/lib/formations';
import type { SkyKey } from '~/types/formations';
import { TO_SCREEN } from '../scene/glsl';

/**
 * 機体目線のときだけ、近くの機体に付ける簡単な形（胴・腕 4 本・回っている羽根の円・脚）。
 * 夜なので暗い灰色で、空の弱い光と、下面の灯の照り返しだけで見える。
 *
 * 寸法は見た目。市販の演出用の機体は差し渡し 0.3〜0.5m ほど
 */

/**
 * 形を付ける機体の数と、付ける範囲（m）。編隊の中では 45m 以内に 100 機前後いるので、たいてい数の上限が先に来る。
 * 境目の機体は画面で 20〜35 画素あり、急に出し入れすると目に付くので、手前から大きさを 0 まで縮めていく
 */
const MAX_BODIES = 20;
const RANGE = 45;
/** 縮め始める距離（形を付ける範囲の端を 1 とする。見た目） */
const SHRINK_FROM = 0.75;
/** 中心から回転翼の軸までの長さ（m）と、羽根の半径（m） */
const ARM = 0.2;
const ROTOR = 0.115;
/** 灯の位置（機体の座標）から胴の中心までの高さ（m）。灯は胴の下に付く */
const LIFT = 0.075;

/** 空ごとの、機体に届く空と街の光（線形の RGB、見た目）。夜空より少し明るい暗い灰色に見える強さ */
const SKY_LIGHT: Readonly<Record<SkyKey, readonly [number, number, number]>> = {
  night: [0.07, 0.08, 0.11],
  twilight: [0.13, 0.12, 0.17],
  dawn: [0.24, 0.2, 0.22],
};

/** 腕の先の向き（45 度ずつずらした 4 方向） */
const CORNERS = [1, 3, 5, 7].map((k) => (k * Math.PI) / 4);

function frameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0) => {
    parts.push(
      g
        .rotateY(yaw)
        .translate(x, y + LIFT, z)
        .toNonIndexed()
    );
  };
  add(new THREE.CylinderGeometry(0.062, 0.078, 0.05, 8), 0, 0, 0);
  add(new THREE.CylinderGeometry(0.03, 0.055, 0.025, 8), 0, 0.037, 0);
  for (const a of CORNERS) {
    const x = Math.cos(a);
    const z = Math.sin(a);
    add(new THREE.BoxGeometry(ARM, 0.016, 0.024), (x * ARM) / 2, 0.006, (z * ARM) / 2, -a);
    add(new THREE.CylinderGeometry(0.02, 0.022, 0.045, 6), x * ARM, 0.014, z * ARM);
    add(new THREE.BoxGeometry(0.01, 0.075, 0.014), x * 0.095, -0.045, z * 0.095, -a);
  }
  return mergeGeometries(parts);
}

function rotorGeometry(): THREE.BufferGeometry {
  return mergeGeometries(
    CORNERS.map((a) =>
      new THREE.CircleGeometry(ROTOR, 20)
        .rotateX(-Math.PI / 2)
        .translate(Math.cos(a) * ARM, LIFT + 0.042, Math.sin(a) * ARM)
    )
  );
}

const VERTEX = /* glsl */ `
varying vec3 vAt;
varying vec3 vNormal2;
varying vec3 vLamp;
varying vec2 vDisc;
void main() {
  vAt = position;
  vNormal2 = normal;
  vLamp = instanceColor;
  vDisc = uv;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
`;

const FRAME_FRAGMENT = /* glsl */ `
uniform vec3 uSky;
varying vec3 vAt;
varying vec3 vNormal2;
varying vec3 vLamp;
${TO_SCREEN}
void main() {
  vec3 n = normalize(vNormal2);
  // 灯は原点。面が灯の方を向くほど、近いほど明るい
  vec3 to = -vAt;
  float d2 = dot(to, to);
  float facing = max(dot(n, to) / sqrt(d2 + 1e-5), 0.0);
  float lamp = facing / (1.0 + d2 * 260.0) + 0.02;
  vec3 light = uSky * (0.6 + 0.4 * n.y) + vLamp * lamp * 3.0;
  gl_FragColor = vec4(toScreen(light * 0.3), 1.0); // 0.3 は塗装の反射率（暗い灰色）
}
`;

const ROTOR_FRAGMENT = /* glsl */ `
uniform vec3 uSky;
varying vec3 vLamp;
varying vec2 vDisc;
${TO_SCREEN}
void main() {
  // 回っている羽根は薄い円に見える。先端の輪だけ少し濃い
  float r = length(vDisc - 0.5) * 2.0;
  float a = 0.10 + 0.14 * smoothstep(0.8, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
  gl_FragColor = vec4(toScreen(uSky * 0.5 + vLamp * 0.035), a);
}
`;

export interface DroneBodies {
  readonly group: THREE.Group;
  setSky: (key: SkyKey) => void;
  /** カメラに近い機体を選んで形を置く。skip は乗っている機体 */
  update: (
    positions: Float32Array,
    colors: Float32Array,
    camera: THREE.Vector3,
    skip: number
  ) => void;
  dispose: () => void;
}

export function createDroneBodies(): DroneBodies {
  const uSky = { value: new THREE.Vector3(...SKY_LIGHT.night) };
  const frame = new THREE.ShaderMaterial({
    uniforms: { uSky },
    vertexShader: VERTEX,
    fragmentShader: FRAME_FRAGMENT,
  });
  const rotor = new THREE.ShaderMaterial({
    uniforms: { uSky },
    vertexShader: VERTEX,
    fragmentShader: ROTOR_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const frames = new THREE.InstancedMesh(frameGeometry(), frame, MAX_BODIES);
  const rotors = new THREE.InstancedMesh(rotorGeometry(), rotor, MAX_BODIES);
  // 位置と灯の色は 2 つの形で共用する
  frames.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BODIES * 3), 3);
  rotors.instanceColor = frames.instanceColor;
  rotors.instanceMatrix = frames.instanceMatrix;
  frames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  frames.instanceColor.setUsage(THREE.DynamicDrawUsage);
  frames.renderOrder = 10;
  rotors.renderOrder = 11;
  const group = new THREE.Group();
  group.add(frames, rotors);
  for (const mesh of [frames, rotors]) mesh.frustumCulled = false;

  const at = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const size = new THREE.Vector3();
  const upright = new THREE.Quaternion();
  /** 近い順の番号と、距離の 2 乗。形を付ける数より 1 機多く調べ、最後の 1 機の距離を範囲の端にする */
  const near: number[] = [];
  const far2: number[] = [];

  return {
    group,
    setSky(key) {
      uSky.value.set(...SKY_LIGHT[key]);
    },
    update(positions, colors, camera, skip) {
      near.length = 0;
      far2.length = 0;
      for (let i = 0; i < DRONE_COUNT; i++) {
        if (i === skip) continue;
        const x = positions[i * 3]! - camera.x;
        const y = positions[i * 3 + 1]! - camera.y;
        const z = positions[i * 3 + 2]! - camera.z;
        const d2 = x * x + y * y + z * z;
        if (d2 > RANGE * RANGE) continue;
        if (near.length > MAX_BODIES) {
          if (d2 >= far2[MAX_BODIES]!) continue;
          near.pop();
          far2.pop();
        }
        let k = near.length;
        while (k > 0 && far2[k - 1]! > d2) k--;
        near.splice(k, 0, i);
        far2.splice(k, 0, d2);
      }
      const edge = near.length > MAX_BODIES ? Math.sqrt(far2[MAX_BODIES]!) : RANGE;
      near.length = Math.min(near.length, MAX_BODIES);
      near.forEach((i, k) => {
        const scale = 1 - THREE.MathUtils.smoothstep(Math.sqrt(far2[k]!), SHRINK_FROM * edge, edge);
        at.compose(place.fromArray(positions, i * 3), upright, size.setScalar(scale));
        frames.setMatrixAt(k, at);
        frames.instanceColor!.setXYZ(k, colors[i * 3]!, colors[i * 3 + 1]!, colors[i * 3 + 2]!);
      });
      frames.count = near.length;
      rotors.count = near.length;
      frames.instanceMatrix.needsUpdate = true;
      frames.instanceColor!.needsUpdate = true;
    },
    dispose() {
      for (const mesh of [frames, rotors]) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      frame.dispose();
      rotor.dispose();
    },
  };
}
