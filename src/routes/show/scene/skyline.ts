import * as THREE from 'three';
import { buildMesh } from './cityMesh';
import { DITHER, TO_SCREEN } from './glsl';
import { GROUND_M } from './groundLights';
import { type City, coastline } from './layout';
import { HAZE_M, SHIP_DRIFT, SKY_LOOKUP } from './optics';
import type { SharedUniforms } from './reflections';
import type { Rgb } from './sky';
import type { StarField } from './stars';

/** 輪郭を画面で外へ広げる幅（画素）。ここから内へ、この 2 倍の幅でなじませる。0.5 なら画素 1 つ分（0.7 は見た目） */
const RIM = '0.7';
/**
 * 陸に敷いた灯の並びを描き始める、カメラの高さ（m）。これより低いと、岸の先の地面では 1 画素が奥行きの方向に
 * 街灯の間隔（約 36m）より長く覆うので、並びは見えない。この 2 倍の高さまでに、平均の明るさから並びへ移す
 */
export const STREETS_FROM = 30;
/** 街の濃淡：灯の最も少ない所の割合と、濃い所までの差（見た目） */
const DENSITY = [0.25, 0.75] as const;

const MESH_VERTEX = /* glsl */ `
attribute vec4 aFacade; // 窓の画像の横・縦、窓明かりの強さ、高さ m（陸の面では負。cityMesh.ts）
attribute vec4 aTone; // 面が出す光、面が空の光を返す割合
attribute float aRoute;
attribute vec4 aEdge; // 隣の壁の向き（x, z）、角の左右、上下の縁の種類（cityMesh.ts の EDGE）
uniform vec3 uAmbient; // 壁に届く空の光
uniform float uPixel; // 1 画素が見込む角度（ラジアン）
uniform vec3 uStreets; // 陸に敷く灯の、平均の明るさ
varying vec2 vUv;
varying vec3 vBase;
varying vec2 vLit; // 窓明かりの強さ、高さ m（STREETS では、陸に敷く灯の強さと、並びを描く割合）
varying vec4 vRim; // 左・右・上・下の輪郭で 0、反対の端で 1。輪郭でない側は全部 1
varying float vSeen; // 船の見える割合。航路の端で薄れる。動かない物は 1
${SKY_LOOKUP}
${SHIP_DRIFT}
void main() {
  vec3 at = position;
  vec3 drift = shipDrift(aRoute);
  at.xz += drift.xy;
  vSeen = drift.z;
  vec3 ray = at - cameraPosition;
  float far = length(ray);
  float air = exp(-far / ${HAZE_M.toFixed(1)});
  vBase = (aTone.rgb + aTone.a * uAmbient) * air + skyAt(vec3(ray.x, max(ray.y, 0.0), ray.z) / far) * (1.0 - air);
  vUv = aFacade.xy;
  vLit = vec2(aFacade.z * air, aFacade.w);
  if (aFacade.w < 0.0) {
    // 街灯は点の光なので、浅い角度で見下ろすほど、画面の同じ広さに入る数が 1/正弦 で増える。0.1 は、浅い角度で手前の
    // 建物に隠れる分。見下ろす角 40 度のときに、灯の画像のとおりの明るさにする（見た目）
    float lamps = vLit.x * 0.74 / (max(-ray.y, 0.0) / far + 0.1);
#ifdef STREETS
    float detail = smoothstep(${STREETS_FROM.toFixed(1)}, ${(2 * STREETS_FROM).toFixed(1)}, cameraPosition.y);
    vLit = vec2(lamps, detail);
    vBase += uStreets * lamps * (1.0 - detail);
#else
    vLit = vec2(0.0);
    vBase += uStreets * lamps;
#endif
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.z = 0.0; // 深度は使わない。カメラの far より遠くても切れない

  // 縦の角は、隣の壁が裏を向いていれば輪郭になる。屋上の縁は、屋上が見えない低い視点のときだけ輪郭になる
  bool side = dot(aEdge.xy, cameraPosition.xz - at.xz) < 0.0;
  bool top = aEdge.w > 1.5 || (aEdge.w > 0.5 && cameraPosition.y < at.y);
  bool base = aEdge.w < -0.5;
  vRim = vec4(side && aEdge.z < 0.0 ? 0.0 : 1.0, side && aEdge.z > 0.0 ? 0.0 : 1.0, top ? 0.0 : 1.0, base ? 0.0 : 1.0);
  vec2 away = vec2(side ? aEdge.z : 0.0, top ? 1.0 : base ? -1.0 : 0.0);
  gl_Position.xy += away * ${RIM} * uPixel * vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * gl_Position.w;
}
`;

const MESH_FRAGMENT = /* glsl */ `
varying vec2 vUv;
varying vec3 vBase;
varying vec2 vLit;
varying vec4 vRim;
varying float vSeen;
${TO_SCREEN}
${DITHER}
#ifdef STREETS
uniform sampler2D tTown;
uniform sampler2D tWaves;
uniform float uTownLight; // 陸の灯の明るさ
/** 陸に敷いた、通りの灯。at は地面の位置 m ÷ 画像 1 枚の長さ m */
vec3 lightAt(vec2 at) {
  // 向きの違う 2 枚を街区ごとに選び、通りの列が地平まで一直線に続かないようにする。
  // 選ぶ形と街の濃淡には、波の画像のゆるい濃淡（B）を、1 枚 2600m と 7100m に引き伸ばして使う
  float area = texture2D(tWaves, at * ${(GROUND_M / 2600).toFixed(4)}).b;
  float dense = texture2D(tWaves, at.yx * ${(GROUND_M / 7100).toFixed(4)}).b;
  vec2 turned = vec2(0.86 * at.x + 0.51 * at.y, 0.86 * at.y - 0.51 * at.x) / 1.27;
  vec3 lamps = mix(texture2D(tTown, at).rgb, texture2D(tTown, turned).rgb, smoothstep(0.47, 0.53, area));
  return lamps * (${DENSITY[0].toFixed(2)} + ${DENSITY[1].toFixed(2)} * smoothstep(0.3, 0.7, dense)) * uTownLight * vLit.x * vLit.y;
}
#else
uniform sampler2D tFacade;
uniform float uWindows; // 窓明かりの明るさ
/** 窓明かりと、通りの灯が壁の下のほうを照らす分（色と、弱まる高さ m は見た目） */
vec3 lightAt(vec2 at) {
  vec3 street = vec3(0.30, 0.195, 0.10) * exp(-vLit.y / 4.0) + vec3(0.028, 0.02, 0.012) * exp(-vLit.y / 30.0);
  return (texture2D(tFacade, at).rgb * vLit.x + street * min(vLit.x * 2.0, 1.0)) * uWindows;
}
#endif
void main() {
  vec3 c = vBase + lightAt(vUv);
  // 輪郭をなじませる。描画の設定の antialias は、画面全体の画素を増やすので使わない。ここは輪郭の 1 画素だけで済む
  vec4 rim = vRim / max(fwidth(vRim), 1e-5);
  float cover = min(min(rim.x, rim.y), min(rim.z, rim.w)) / (2.0 * ${RIM});
  gl_FragColor = vec4(toScreen(c) + dither(), min(cover, 1.0) * vSeen);
}
`;

const LIGHT_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute vec3 aLamp; // 直径 m、明滅のずれ、航路
uniform float uMaxSize; // 大きさの上限（画素）
uniform float uPixel; // 1 画素が見込む角度（ラジアン）
uniform float uBlink; // 1 なら明滅する。0 なら点きっぱなし
varying vec3 vLight;
varying float vReach; // 点の半径 ÷ 芯の標準偏差
${SHIP_DRIFT}
void main() {
  vec3 at = position;
  vec3 drift = shipDrift(aLamp.z);
  at.xz += drift.xy;
  float far = distance(at, cameraPosition);
  float px = aLamp.x / (uPixel * far);
  // 光の形は正規分布。標準偏差が 0.65 画素より細いと、動いたときに画素の間で明るさが揺れてちらつく
  float core = max(0.35 * px, 0.65);
  float size = clamp(6.0 * core, 4.0, uMaxSize);
  vReach = 0.5 * size / core;
  // 航空障害灯と灯浮標：3 秒でゆっくり明滅する
  float wave = 0.5 + 0.5 * sin(6.2831853 * (uTime / 3.0 + aLamp.y));
  float blink = aLamp.y > 0.0 ? mix(1.0, 0.06 + 0.94 * wave * wave, uBlink) : 1.0;
  // 細い灯は、広げた面積の分だけ暗くする（直径 px の円と、標準偏差 core の正規分布の、光の合計が同じになる）
  float thin = min(1.0, px * px / (8.0 * core * core));
  vLight = aColor * blink * thin * drift.z * exp(-far / ${HAZE_M.toFixed(1)});
  gl_PointSize = size;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  gl_Position.z = 0.0;
}
`;

const LIGHT_FRAGMENT = /* glsl */ `
varying vec3 vLight;
varying float vReach;
${TO_SCREEN}
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float k = r * vReach;
  // 端で必ず 0 にして、四角い縁を出さない
  gl_FragColor = vec4(toScreen(vLight * exp(-0.5 * k * k) * (1.0 - r * r) * step(r, 1.0)), 0.0);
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

const STAR_FRAGMENT = /* glsl */ `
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

/** 陸・街・橋・船の形と、その灯の点 */
export function createSkyline(o: {
  city: City;
  facade: THREE.Texture;
  /** 陸に敷く通りの灯（groundLights.ts）と、その平均の明るさ */
  town: THREE.Texture;
  townAverage: Rgb;
  /** 灯のむらに使う波の画像（waves.ts） */
  waves: THREE.Texture;
  shared: SharedUniforms;
}) {
  const { lights } = o.city;
  const arrays = buildMesh(o.city, coastline());
  const geometry = geometryOf({
    position: [arrays.position, 3],
    aFacade: [arrays.facade, 4],
    aTone: [arrays.tone, 4],
    aRoute: [arrays.route, 1],
    aEdge: [arrays.edge, 4],
  });
  geometry.setIndex(new THREE.BufferAttribute(arrays.index, 1));
  const uniforms = {
    ...o.shared,
    tFacade: { value: o.facade },
    tTown: { value: o.town },
    tWaves: { value: o.waves },
    uAmbient: { value: new THREE.Vector3() },
    uStreets: { value: new THREE.Vector3() },
    uWindows: { value: 0.5 },
    uTownLight: { value: 0.5 },
  };
  const surface = (defines: Record<string, string>) =>
    new THREE.ShaderMaterial({
      defines,
      vertexShader: MESH_VERTEX,
      fragmentShader: MESH_FRAGMENT,
      uniforms,
      depthTest: false,
      depthWrite: false,
      // 輪郭の 1 画素を、後ろに塗ってある物となじませる。canvas の透明度は変えない
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
  const material = surface({});
  // 陸だけを、同じ頂点のうちの先頭の分で描く層。灯の並びは画素ごとの計算が重いので、見える高さのときだけ使う
  const streetsGeometry = new THREE.BufferGeometry();
  streetsGeometry.attributes = geometry.attributes;
  streetsGeometry.index = geometry.index;
  streetsGeometry.boundingSphere = new THREE.Sphere();
  streetsGeometry.setDrawRange(0, arrays.land);
  const streetsMaterial = surface({ STREETS: '' });
  const lampGeometry = geometryOf({
    position: [lights.flatMap((l) => [l.x, l.y, l.z]), 3],
    aColor: [lights.flatMap((l) => [...l.color]), 3],
    aLamp: [lights.flatMap((l) => [l.size, l.blink, l.route]), 3],
  });
  const lampUniforms = { ...o.shared, uMaxSize: { value: 24 } };
  const lampMaterial = new THREE.ShaderMaterial({
    vertexShader: LIGHT_VERTEX,
    fragmentShader: LIGHT_FRAGMENT,
    uniforms: lampUniforms,
    depthTest: false,
    depthWrite: false,
    ...LIGHT_BLENDING,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const streets = new THREE.Mesh(streetsGeometry, streetsMaterial);
  const lamps = new THREE.Points(lampGeometry, lampMaterial);
  for (const layer of [mesh, streets, lamps]) layer.frustumCulled = false;
  return {
    /** 陸に敷いた灯の並び。描いている間は、mesh のほうの陸を省く */
    streets,
    mesh,
    lamps,
    /** 壁に届く空の光 */
    ambient: uniforms.uAmbient.value,
    lampUniforms,
    /** 陸の灯の並びを描くか。描かないときの陸は、平均の明るさで一様に光る */
    setStreets(on: boolean) {
      streets.visible = on;
      geometry.setDrawRange(on ? arrays.land : 0, Infinity);
    },
    /** 窓明かりと、陸に敷いた灯の明るさ */
    setLights(windows: number, ground: number) {
      uniforms.uWindows.value = windows;
      uniforms.uTownLight.value = ground;
      // 濃淡（DENSITY）の平均を掛ける
      const scale = ground * (DENSITY[0] + DENSITY[1] / 2);
      uniforms.uStreets.value.fromArray(o.townAverage).multiplyScalar(scale);
    },
    dispose() {
      const own = [
        geometry,
        material,
        streetsGeometry,
        streetsMaterial,
        lampGeometry,
        lampMaterial,
      ];
      for (const d of own) d.dispose();
    },
  };
}

export function createStarLayer(o: { field: StarField; shared: SharedUniforms; twinkle: boolean }) {
  const geometry = geometryOf({ position: [o.field.directions, 3], aColor: [o.field.colors, 3] });
  const material = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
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
