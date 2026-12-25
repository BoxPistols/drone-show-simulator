import * as THREE from 'three';
import { TO_SCREEN } from '../scene/glsl';

/**
 * 機体の灯。1 機を 1 つの点で描き、芯（白に寄せた小さく強い光）と、にじみ（色の付いた大きく淡い光）を
 * 同じ点の中で計算する。
 *
 * - 大きさは「実寸（m）× pixelScale ÷ 距離（m）」。pixelScale は描画先の高さと画角から決めるので、
 *   本体・小窓・解像度の変更のどこでも同じ実寸に見える
 * - 混ぜ方はスクリーン合成（結果 = 1 - (1-下)(1-上)）。足し算と違い、にじみが何枚重なっても 1 を超えず、
 *   色の比も保たれるので、白い塊にならない
 * - 色は自分で sRGB に直して書く（scene/glsl.ts の toScreen）
 */

/** 遠くから見た灯の直径（m）。目やカメラの中の光のにじみを含めた、見た目の大きさ */
const LIGHT_FAR = 0.95;
/** すぐ近くで見た灯の直径（m）。機体の下面に付く、光る半球の大きさ */
const LIGHT_NEAR = 0.18;
/** 暗く抑えた灯（熊の頭の中など）を、すぐ近くで見るときに明るくする倍率の上限（見た目） */
const NEAR_GAIN = 2.5;
/** 近くの見え方から遠くの見え方へ移る距離（m） */
const NEAR_FROM = 8;
const NEAR_TO = 130;
/** にじみの直径。描画先の高さに対する割合（高さ 900px で約 29px） */
const HALO_FRACTION = 0.032;
/** 点の直径の上限。描画先の高さに対する割合（高さ 900px で約 63px）。隣の機体で画面が埋まらないように */
const MAX_FRACTION = 0.07;
/**
 * 上の 2 つは、縦長の画面では高さの代わりに「幅のこの倍」を基準にする（見た目）。編隊は幅に合わせて
 * 小さく写るので、にじみだけが高さのままだと、隣の灯とつながって太い線に見える
 */
const TALL_VIEW = 1.2;

/** 描画先（本体か小窓）の高さ px と投影行列から決まる、点の大きさの換算 */
export interface PointScale {
  /** px = 大きさm × pixelScale ÷ 距離m */
  pixelScale: number;
  /** 点の直径の上限（px） */
  maxSize: number;
  /** にじみの直径（px） */
  halo: number;
}

export function pointScale(heightPx: number, camera: THREE.PerspectiveCamera): PointScale {
  const span = heightPx * Math.min(1, camera.aspect * TALL_VIEW);
  return {
    pixelScale: (heightPx * camera.projectionMatrix.elements[5]!) / 2,
    maxSize: Math.max(6, span * MAX_FRACTION),
    halo: Math.max(3, span * HALO_FRACTION),
  };
}

/** 光を重ねる材料に共通の混ぜ方。スクリーン合成で、画面の不透明度は変えない */
export const LIGHT_BLENDING = {
  transparent: true,
  depthWrite: false,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcColorFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
} as const;

const VERTEX = /* glsl */ `
uniform float pixelScale;
uniform float maxSize;
uniform float haloSize;
uniform float sizeScale;
uniform float glow;
varying vec3 vLight;
varying float vCore;
varying float vSize;

void main() {
  // 消してある機体は描かない（画面の外へ出す）
  if (color.r + color.g + color.b < 0.002) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    return;
  }
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = max(-mv.z, 0.1);
  float far = smoothstep(${NEAR_FROM.toFixed(1)}, ${NEAR_TO.toFixed(1)}, dist);
  float meters = mix(${LIGHT_NEAR.toFixed(2)}, ${LIGHT_FAR.toFixed(2)}, far) * sizeScale;
  float core = meters * pixelScale / dist;
  // 1.6px より小さい点は、大きさを止めて明るさで小ささを表す。画素の間でちらつかせないため
  float shrink = min(1.0, core / 1.6);
  float level = max(color.r, max(color.g, color.b));
  float gain = clamp(1.0 / max(level, 0.01), 1.0, ${NEAR_GAIN.toFixed(1)}); // 1 を超えて白く飛ばさない
  vLight = color * shrink * shrink * mix(gain, 1.0, far);
  vCore = clamp(core, 1.6, maxSize * 0.4);
  float halo = glow > 0.0 ? max(haloSize, vCore * 2.8) : 0.0;
  vSize = min(max(vCore + 1.5, halo), maxSize);
  gl_PointSize = vSize;
}
`;

const FRAGMENT = /* glsl */ `
uniform float glow;
varying vec3 vLight;
varying float vCore;
varying float vSize;
${TO_SCREEN}

void main() {
  float d = length(gl_PointCoord - 0.5) * vSize;
  // 大きく写る近い灯ほど 1。平らな円ではなく、中心が明るく縁へ弱まる光る半球に見せる
  float big = smoothstep(4.0, 10.0, vCore);
  float rc = d / (vCore * 0.5);
  // 芯。縁の 1px をぼかす
  float core = mix(1.0, exp(-3.0 * rc * rc), big) *
    (1.0 - smoothstep(vCore * 0.5 - 0.6, vCore * 0.5 + 0.6, d));
  // にじみ。芯のすぐ外で急に弱まり、残りは淡く広がって縁で 0 になる。
  // 淡い方を強くすると、間隔の狭い線（心臓・立方体）が点の列ではなく 1 本の管に見える
  float r = min(1.0, d / (vSize * 0.5));
  float edge = 1.0 - r;
  float halo = glow * edge * edge *
    (0.018 + mix(0.30 * exp(-18.0 * r * r), 0.42 * exp(-8.0 * r * r), big));
  // 強い光ほど、また大きく写るほど、芯は白く飛んで見える。暗い灯は色のまま
  float level = max(vLight.r, max(vLight.g, vLight.b));
  float white = min(0.85, 0.3 * level + 0.6 * big * exp(-7.0 * rc * rc));
  vec3 hot = mix(vLight, vec3(level), white);
  gl_FragColor = vec4(toScreen(hot * core * 1.25 + vLight * halo), 1.0);
}
`;

export interface DroneLights {
  readonly points: THREE.Points;
  setScale: (scale: PointScale) => void;
  /** 灯の大きさ（設定の「機体の大きさ」）と、にじみの強さ（0 で芯だけ） */
  setLook: (size: number, glow: number) => void;
  dispose: () => void;
}

export function createDroneLights(
  positions: THREE.BufferAttribute,
  colors: THREE.BufferAttribute
): DroneLights {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', colors);
  const uniforms = {
    pixelScale: { value: 1000 },
    maxSize: { value: 60 },
    haloSize: { value: 28 },
    sizeScale: { value: 1 },
    glow: { value: 1 },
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
  points.renderOrder = 20;
  return {
    points,
    setScale(s) {
      uniforms.pixelScale.value = s.pixelScale;
      uniforms.maxSize.value = s.maxSize;
      uniforms.haloSize.value = s.halo;
    },
    setLook(size, glow) {
      uniforms.sizeScale.value = size;
      uniforms.glow.value = glow;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
