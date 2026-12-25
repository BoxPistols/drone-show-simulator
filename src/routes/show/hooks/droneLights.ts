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
/**
 * 灯の直径がにじみの直径のこの割合を超えると、大きく写る近い灯として、点ではなく光る半球に描き始め、
 * もう一方で全部がそうなる（見た目）。割合で決めるので、画面の細かさ（DPR）が違っても同じ見え方になる
 */
const BIG_FROM = 0.18;
const BIG_TO = 0.35;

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

/**
 * 明るさの 1/2.4 乗 → 画面の値（sRGB）。
 * toScreen のべき乗は「灯の色」と「光の形」に分けて掛けられる：(色 × 形)^(1/2.4) = 色^(1/2.4) × 形^(1/2.4)。
 * 色の分は頂点で 1 回だけ計算し、形は初めから 1/2.4 乗した式で持つので、画素ごとのべき乗と指数が要らない
 * （660 個の点を塗る量は、重なりも数えて画面の 3 分の 1 枚分ほど）。sRGB の暗い部分の直線は、上の式に接する
 * 放物線で代える（ずれは 1/255 未満）。明るさ 0.6 までの光に使う（toScreen が丸めるのは、それより上だけ）
 */
export const ROOT_TO_SCREEN = /* glsl */ `
vec3 rootToScreen(vec3 a) {
  return mix(5.06 * a * a, 1.055 * a - 0.055, step(0.1043, a));
}
`;

const VERTEX = /* glsl */ `
uniform float pixelScale;
uniform float maxSize;
uniform float haloSize;
uniform float sizeScale;
uniform float glow;
varying vec4 vHalo; // にじみの色（明るさの 1/2.4 乗）と、中心の濃さ
varying vec4 vHot; // 芯の色（画面の値）と、にじみの締まり
varying vec4 vShape; // 点の直径・芯の半径・にじみの半径（px）と、大きく写る近い灯ほど 1 になる値
${TO_SCREEN}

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
  float px = mix(${LIGHT_NEAR.toFixed(2)}, ${LIGHT_FAR.toFixed(2)}, far) * sizeScale * pixelScale / dist;
  float big = smoothstep(${BIG_FROM.toFixed(2)}, ${BIG_TO.toFixed(2)}, px / haloSize);

  // 1.6px より小さい点は、大きさを止めて明るさで小ささを表す。画素の間でちらつかせないため
  float shrink = min(1.0, px / 1.6);
  float level = max(color.r, max(color.g, color.b));
  float gain = clamp(1.0 / max(level, 0.01), 1.0, ${NEAR_GAIN.toFixed(1)}); // 1 を超えて白く飛ばさない
  float dim = shrink * shrink * mix(gain, 1.0, far);
  vec3 light = color * dim;
  level *= dim;

  vHalo = vec4(pow(light * glow, vec3(1.0 / 2.4)), mix(0.405, 0.50, big));
  // 強い光ほど、芯は白く飛んで見える。暗い灯は色のまま
  vec3 hot = mix(light, vec3(level), 0.3 * level);
  vHot = vec4(toScreen(hot * 1.25 + light * glow * mix(0.32, 0.44, big)), mix(3.2, 1.2, big));

  float core = clamp(px, 1.6, maxSize * 0.4);
  float halo = min(max(haloSize, core * 2.8), maxSize);
  // にじみの外側の、画面の 1 段（1/255）の半分より暗くなる所は描かない。暗い灯ほど小さな点で済む
  float reach = 1.0 - 0.09 / max(pow(level * glow, 1.0 / 2.4), 0.09);
  float size = min(max(core + 1.5, halo * reach), maxSize);
  vShape = vec4(size, core * 0.5, halo * 0.5, big);
  gl_PointSize = size;
}
`;

const FRAGMENT = /* glsl */ `
varying vec4 vHalo;
varying vec4 vHot;
varying vec4 vShape;
${ROOT_TO_SCREEN}

void main() {
  float d = length(gl_PointCoord - 0.5) * vShape.x;
  // にじみの形（見た目、1/2.4 乗した値）。芯のすぐ外で急に弱まり、残りは淡く広がって縁で 0 になる。
  // 淡い方（0.218）を強くすると、間隔の狭い線（心臓・立方体）が点の列ではなく 1 本の管に見える
  float r = min(1.0, d / vShape.z);
  float near = max(1.0 - vHot.a * r * r, 0.0);
  vec3 halo = rootToScreen(vHalo.rgb * ((1.0 - r) * (0.218 + vHalo.a * near * near * near)));
  // 芯。遠い灯は縁の 1px をぼかした丸、大きく写る近い灯は中心が明るく縁へ弱まる光る半球
  float disc = sqrt(1.0 - smoothstep(vShape.y - 0.6, vShape.y + 0.6, d));
  float rc = d / vShape.y;
  float dome = max(1.0 - rc * rc, 0.0);
  vec3 c = mix(halo, vHot.rgb, mix(disc, dome, vShape.w));
  // 光る半球の中心は、さらに白く飛ぶ
  float peak = dome * dome;
  peak *= peak * peak;
  c = mix(c, vec3(max(vHot.r, max(vHot.g, vHot.b))), 0.7 * vShape.w * peak);
  gl_FragColor = vec4(c, 1.0);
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
