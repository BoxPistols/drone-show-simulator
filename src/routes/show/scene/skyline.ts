import * as THREE from 'three';
import { buildMesh } from './cityMesh';
import { DITHER, TO_SCREEN } from './glsl';
import type { City } from './layout';
import { HAZE_M, SHIP_DRIFT, SKY_LOOKUP } from './optics';
import type { SharedUniforms } from './reflections';
import type { StarField } from './stars';

const MESH_VERTEX = /* glsl */ `
attribute vec4 aFacade; // 窓の画像の横・縦、窓明かりの強さ、高さ m
attribute vec4 aTone; // 壁が出す光、壁が空の光を返す割合
attribute float aRoute;
uniform vec3 uAmbient; // 壁に届く空の光
varying vec2 vUv;
varying vec3 vBase;
varying vec2 vLit;
${SKY_LOOKUP}
${SHIP_DRIFT}
void main() {
  vec3 at = position;
  at.xz += shipDrift(aRoute).xy;
  vec3 ray = at - cameraPosition;
  float far = length(ray);
  float air = exp(-far / ${HAZE_M.toFixed(1)});
  vBase = (aTone.rgb + aTone.a * uAmbient) * air + skyAt(vec3(ray.x, max(ray.y, 0.0), ray.z) / far) * (1.0 - air);
  vUv = aFacade.xy;
  vLit = vec2(aFacade.z * air, aFacade.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.z = 0.0; // 深度は使わない。カメラの far より遠くても切れない
}
`;

const MESH_FRAGMENT = /* glsl */ `
uniform sampler2D tFacade;
uniform float uWindows; // 窓明かりの明るさ
varying vec2 vUv;
varying vec3 vBase;
varying vec2 vLit;
${TO_SCREEN}
${DITHER}
void main() {
  vec3 c = vBase + texture2D(tFacade, vUv).rgb * vLit.x * uWindows;
  // 通りの灯が、壁の下のほうだけを照らす
  c += vec3(0.05, 0.034, 0.018) * exp(-vLit.y / 7.0) * min(vLit.x * 4.0, 1.0);
  gl_FragColor = vec4(toScreen(c) + dither(), 1.0);
}
`;

const LIGHT_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute vec3 aLamp; // 直径 m、明滅のずれ、航路
uniform float uMaxSize; // 大きさの上限（画素）
uniform float uPixel; // 1 画素が見込む角度（ラジアン）
uniform float uBlink; // 1 なら明滅する。0 なら点きっぱなし
varying vec3 vLight;
${SHIP_DRIFT}
void main() {
  vec3 at = position;
  vec3 drift = shipDrift(aLamp.z);
  at.xz += drift.xy;
  float far = distance(at, cameraPosition);
  float px = aLamp.x / (uPixel * far);
  float size = clamp(px, 2.0, uMaxSize);
  // 航空障害灯と灯浮標：3 秒でゆっくり明滅する
  float wave = 0.5 + 0.5 * sin(6.2831853 * (uTime / 3.0 + aLamp.y));
  float blink = aLamp.y > 0.0 ? mix(1.0, 0.06 + 0.94 * wave * wave, uBlink) : 1.0;
  // 2 画素より小さい灯は、広げた分だけ暗くする（遠い灯が実際より明るく見えるのと、動いたときのちらつきを防ぐ）
  float thin = min(1.0, px / size);
  vLight = aColor * blink * thin * drift.z * exp(-far / ${HAZE_M.toFixed(1)});
  gl_PointSize = size;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.z = 0.0;
}
`;

const STAR_VERTEX = /* glsl */ `
attribute vec3 aColor;
uniform float uPixel;
uniform float uTwinkle; // 1 ならまたたく
uniform float uTime;
varying vec3 vLight;
${SKY_LOOKUP}
void main() {
  // 星は無限に遠いので、カメラの向きだけを掛ける
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = 0.0;
  // 明るい星ほど少し大きく。角度で決めるので、小窓では小さくなって暗い星から消える
  float bright = max(aColor.g, max(aColor.r, aColor.b));
  float px = (0.0015 + 0.0014 * sqrt(bright)) / uPixel;
  float size = clamp(px, 1.6, 4.0);
  // 背景の空が明るいほど、星は見えなくなる（境目の明るさは見た目）
  float wash = skyAt(position).g / 0.016;
  float shimmer = 1.0 - uTwinkle * 0.3 * (0.5 + 0.5 * sin(uTime * (1.1 + fract(position.x * 71.0) * 1.7) + position.z * 90.0));
  vLight = aColor * min(1.0, px * px / (size * size)) * shimmer / (1.0 + wash * wash);
  gl_PointSize = size;
}
`;

const POINT_FRAGMENT = /* glsl */ `
varying vec3 vLight;
${TO_SCREEN}
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  gl_FragColor = vec4(toScreen(vLight * (1.0 - smoothstep(0.15, 1.0, r))), 0.0);
}
`;

/**
 * 光を重ねる混ぜ方。画面の値（sRGB）どうしをそのまま足すと明るくなりすぎるので、1 を超えないスクリーン合成にする。
 * canvas の透明度は変えない
 */
const LIGHT_BLENDING = {
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcColorFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

function geometryOf(list: Record<string, readonly [data: ArrayLike<number>, size: number]>) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(list)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(Float32Array.from(data), size));
  }
  // 画面の外かどうかは判定しない（常に描く）ので、範囲は空でよい
  geometry.boundingSphere = new THREE.Sphere();
  return geometry;
}

/** 街・橋・船の形と、その灯の点 */
export function createSkyline(o: { city: City; facade: THREE.Texture; shared: SharedUniforms }) {
  const { lights } = o.city;
  const arrays = buildMesh(o.city);
  const geometry = geometryOf({
    position: [arrays.position, 3],
    aFacade: [arrays.facade, 4],
    aTone: [arrays.tone, 4],
    aRoute: [arrays.route, 1],
  });
  geometry.setIndex(new THREE.BufferAttribute(arrays.index, 1));
  const uniforms = {
    ...o.shared,
    tFacade: { value: o.facade },
    uAmbient: { value: new THREE.Vector3() },
    uWindows: { value: 0.5 },
  };
  const material = new THREE.ShaderMaterial({
    vertexShader: MESH_VERTEX,
    fragmentShader: MESH_FRAGMENT,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  const lampGeometry = geometryOf({
    position: [lights.flatMap((l) => [l.x, l.y, l.z]), 3],
    aColor: [lights.flatMap((l) => [...l.color]), 3],
    aLamp: [lights.flatMap((l) => [l.size, l.blink, l.route]), 3],
  });
  const lampUniforms = { ...o.shared, uMaxSize: { value: 24 } };
  const lampMaterial = new THREE.ShaderMaterial({
    vertexShader: LIGHT_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    uniforms: lampUniforms,
    depthTest: false,
    depthWrite: false,
    ...LIGHT_BLENDING,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const lamps = new THREE.Points(lampGeometry, lampMaterial);
  mesh.frustumCulled = false;
  lamps.frustumCulled = false;
  return {
    mesh,
    lamps,
    uniforms,
    lampUniforms,
    dispose() {
      for (const d of [geometry, material, lampGeometry, lampMaterial]) d.dispose();
    },
  };
}

export function createStarLayer(o: { field: StarField; shared: SharedUniforms; twinkle: boolean }) {
  const geometry = geometryOf({ position: [o.field.directions, 3], aColor: [o.field.colors, 3] });
  const material = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: POINT_FRAGMENT,
    uniforms: { ...o.shared, uTwinkle: { value: o.twinkle ? 1 : 0 } },
    depthTest: false,
    depthWrite: false,
    ...LIGHT_BLENDING,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return {
    points,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
