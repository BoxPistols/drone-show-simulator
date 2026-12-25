import * as THREE from 'three';
import type { City } from './layout';
import { SHIP_DRIFT, WAVE_LAYERS } from './optics';
import type { Band } from './roofline';

/**
 * 海に映る光の絵。機体・岸の灯・橋・船の灯と、街並みの影を、縦に伸びた形で小さな描画先へ描いておき、
 * 海のシェーダーがそれを波の傾きの分だけずらして読む。
 *
 * 伸び方は水面の光学で決まる：視線と灯の両方に合う面の傾きが要るので、灯の光は「必要な傾きが波の傾きの
 * ばらつきに収まる範囲」に縦の筋として広がる。低い目の高さほど長く、高い所から見るほど短い。
 * 描画先は本体と同じカメラの画面を、水平線から下だけ、横は細かく縦は粗く持つ。筋は縦になめらかなので粗くてよい。
 * 足し合わせは線形の明るさで行う（画面の値 sRGB で足すと、重なった筋が実際より明るくなる）
 */

/** 画面の左右と下へ、余分に描く割合。波の傾きで画面の外の光が映り込むため */
const MARGIN_X = 1.1;
const MARGIN_BOTTOM = 1.4;

const VERTEX = /* glsl */ `
attribute vec3 aAt; // 灯の位置 m
attribute vec3 aColor; // 線形 RGB
#ifdef DRONES
  const vec4 aShape = vec4(1.6, 0.0, 0.0, 0.0);
#else
  attribute vec4 aShape; // 直径（街並みの帯なら幅）m、明滅のずれ、航路、街並みの帯なら 1
#endif
uniform vec3 uFrame; // 描画先の範囲（NDC）：横の半幅・下端・上端
uniform float uTexel; // 描画先の 1 画素が横に見込む角度
uniform float uBlink;
uniform float uShine;
varying vec3 vLight;
varying vec4 vSea; // 海面の点までの水平距離、横の位置 -1〜1、灯までの水平距離、灯の高さ
varying vec4 vBeam; // 光の強さ、筋の両端の傾き（手前・奥）、街並みの帯なら 1
${WAVE_LAYERS}
${SHIP_DRIFT}
/** 筋を描く範囲。必要な傾きが、傾きの標準偏差のこの倍数になる所まで */
const float CUT = 3.0;
void main() {
  vec3 at = aAt;
  vec3 drift = shipDrift(aShape.z);
  at.xz += drift.xy;
  float eye = max(cameraPosition.y, 0.5);
  float high = max(at.y, 0.2);
  vec2 to = at.xz - cameraPosition.xz;
  float far = max(length(to), 1.0);
  vec2 dir = to / far;
  bool band = aShape.w > 0.5;

  // 平らな海なら映る所と、そこでの波の傾きのばらつき。奥ほど波が細かくなるので、奥の端は描かない波の全部で取る
  float mirror = far * eye / (eye + high);
  float calm = sqrt(roughness(waveKeep(uPixel * (mirror * mirror + eye * eye) / eye * 1.5)));
  float rough = sqrt(roughness(vec3(0.0)));
  // 両端の距離 x。小さい角度では「必要な傾き = (eye / x - high / (far - x)) / 2」なので、2 次式で解ける
  float steep = (eye + high) / far;
  vec2 reach = 2.0 * CUT * vec2(calm, rough) * (1.0 + steep * steep);
  float b = high + eye + reach.x * far;
  float nearEnd = (b - sqrt(max(b * b - 4.0 * reach.x * eye * far, 0.0))) / (2.0 * reach.x);
  b = high + eye - reach.y * far;
  float farEnd = (sqrt(b * b + 4.0 * reach.y * eye * far) - b) / (2.0 * reach.y);
  bool tip = position.y < 0.5;
  float x = tip ? (band ? far : min(farEnd, far * 0.9995)) : nearEnd;

  // 横の半幅：灯の大きさ + 波の横向きの傾きによるにじみ。描画先の画素より細くはせず、その分だけ暗くする
  float own = aShape.x * 0.5 * x / far;
  float smear = 2.6 * SIDEWAYS * (tip ? rough : calm) * mix(eye, high, x / far);
  float wide = max(own + smear, uTexel * sqrt(x * x + eye * eye));
  float disc = 0.7854 * aShape.x * aShape.x;
  vBeam = vec4(disc * POWER * smear / wide, CUT * calm, CUT * rough, aShape.w);
  if (band) wide = own;
  vec2 p = cameraPosition.xz + dir * x + vec2(-dir.y, dir.x) * position.x * wide;

  vec4 clip = projectionMatrix * viewMatrix * vec4(p.x, 0.0, p.y, 1.0);
  gl_Position = vec4(clip.x / uFrame.x, (clip.y * 2.0 - (uFrame.y + uFrame.z) * clip.w) / (uFrame.z - uFrame.y), 0.0, clip.w);
  float wave = 0.5 + 0.5 * sin(6.2831853 * (uTime / 3.0 + aShape.y));
  float blink = aShape.y > 0.0 ? mix(1.0, 0.06 + 0.94 * wave * wave, uBlink) : 1.0;
  vLight = aColor * uShine * blink * drift.z;
  vSea = vec4(x, position.x, far, high);
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vLight;
varying vec4 vSea;
varying vec4 vBeam;
${WAVE_LAYERS}
/** 正規分布の累積の近似 */
float below(float t) {
  return 1.0 / (1.0 + exp(-1.7 * t));
}
void main() {
  float eye = max(cameraPosition.y, 0.5);
  float dist2 = vSea.x * vSea.x + eye * eye;
  float s2 = roughness(waveKeep(uPixel * dist2 / eye));
  vec2 down = vec2(vSea.x, eye) / sqrt(dist2); // 見下ろす角の余弦と正弦
  vec2 lamp = vec2(max(vSea.z - vSea.x, 0.01), vSea.w); // 海面の点から見た灯の場所
  float apart2 = dot(lamp, lamp);
  vec2 up = lamp / sqrt(apart2);
  // 灯がちょうど映る面の傾き
  float need = (up.x - down.x) / (up.y + down.y);
  if (vBeam.w > 0.5) {
    // 街並み：地平から屋根までのどこかを映す割合。空を隠す分を A に持つ
    float s = sqrt(s2);
    float level = (1.0 - down.x) / down.y;
    float cover = (1.0 - below(need / s) / below(level / s)) * (1.0 - abs(vSea.y));
    gl_FragColor = vec4(vLight * cover, cover);
    return;
  }
  // Cox-Munk（1954）のきらめきの式。光の強さ × 傾きの確率 ÷ (4 × 灯までの距離² × 見下ろす角の正弦)。灯そのものより明るくはしない
  float glint = vBeam.x * exp(-need * need / (2.0 * s2)) / (25.1327 * s2 * apart2 * down.y);
  float ends = 1.0 - smoothstep(0.7, 1.0, abs(need) / (need > 0.0 ? vBeam.y : vBeam.z));
  float side = 1.0 - vSea.y * vSea.y;
  gl_FragColor = vec4(vLight * min(glint, 1.0) * ends * side * side, 0.0);
}
`;

export interface Reflections {
  readonly texture: THREE.Texture;
  /** 海のシェーダーが読む位置の換算（NDC）：横の半幅・下端・上端 */
  readonly frame: THREE.Vector3;
  /** uShine = 街の灯の筋の強さ */
  readonly uniforms: { uShine: THREE.IUniform<number> };
  resize(width: number, height: number): void;
  /** 海が画面に入らない向きなら描かずに false */
  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): boolean;
  dispose(): void;
}

/** 層をまたいで同じ値を使う uniform */
export interface SharedUniforms {
  tSky: THREE.IUniform<THREE.Texture>;
  uTime: THREE.IUniform<number>;
  uRoutes: THREE.IUniform<THREE.Vector4[]>;
  uPixel: THREE.IUniform<number>;
  uWaves: THREE.IUniform<number>;
  uBlink: THREE.IUniform<number>;
}

/**
 * 灯の光の強さの倍率（見た目）。画面の白は 1 で頭打ちだが、実際の灯はその何倍も明るいので、映り込みではその分を足す。
 * 街の灯は 1.3km 以上離れて弱まるので、岸の近くの筋が見える程度まで大きくする
 */
const DRONE_POWER = 2.2;
const LAMP_POWER = 60;
/** 機体の筋の横のにじみの倍率（見た目）。式のとおり（1）だと 660 本が溶け合って 1 枚の板に見えるので、1 機ずつの筋が分かる細さにする */
const DRONE_SIDEWAYS = 0.5;

export function createReflections(o: {
  positions: THREE.BufferAttribute;
  colors: THREE.BufferAttribute;
  count: number;
  city: City;
  bands: readonly Band[];
  shared: SharedUniforms;
}): Reflections {
  const target = new THREE.WebGLRenderTarget(16, 16, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    generateMipmaps: false,
  });
  const frame = new THREE.Vector3(MARGIN_X, -MARGIN_BOTTOM, 1);
  const uTexel = { value: 0.002 };
  const { shared } = o;

  // 筋 1 本 = 四角形 1 枚。x は横、y は 0 が遠い端・1 が近い端
  const quad = new THREE.BufferAttribute(
    new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]),
    3
  );
  const index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1);
  const make = (
    attributes: Record<string, THREE.InstancedBufferAttribute>,
    count: number,
    shine: THREE.IUniform<number>,
    defines: Record<string, string>
  ) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', quad);
    geometry.setIndex(index);
    for (const [name, a] of Object.entries(attributes)) geometry.setAttribute(name, a);
    geometry.instanceCount = count;
    geometry.boundingSphere = new THREE.Sphere();
    const material = new THREE.ShaderMaterial({
      defines,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms: { ...shared, uFrame: { value: frame }, uTexel, uShine: shine },
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  };

  // 機体の点と同じ配列を、筋ごとに 1 つずつ読む形で共用する
  const at = new THREE.InstancedBufferAttribute(o.positions.array, 3);
  const color = new THREE.InstancedBufferAttribute(o.colors.array, 3);
  at.setUsage(THREE.DynamicDrawUsage);
  color.setUsage(THREE.DynamicDrawUsage);
  const drones = make(
    { aAt: at, aColor: color },
    o.count,
    { value: 1 },
    { DRONES: '', POWER: DRONE_POWER.toFixed(1), SIDEWAYS: DRONE_SIDEWAYS.toFixed(1) }
  );

  const lamps = o.city.lights.filter((l) => l.streak > 0);
  const list = (values: number[], size: number) =>
    new THREE.InstancedBufferAttribute(new Float32Array(values), size);
  const uShine = { value: 1 };
  const town = make(
    {
      aAt: list(
        [...o.bands.flatMap((b) => [b.x, b.height, b.z]), ...lamps.flatMap((l) => [l.x, l.y, l.z])],
        3
      ),
      aColor: list(
        [
          ...o.bands.flatMap((b) => [...b.color]),
          ...lamps.flatMap((l) => l.color.map((v) => v * l.streak)),
        ],
        3
      ),
      aShape: list(
        [
          ...o.bands.flatMap((b) => [b.width, 0, 0, 1]),
          ...lamps.flatMap((l) => [l.size, l.blink, l.route, 0]),
        ],
        4
      ),
    },
    o.bands.length + lamps.length,
    uShine,
    { POWER: LAMP_POWER.toFixed(1), SIDEWAYS: '1.0' }
  );

  const scene = new THREE.Scene();
  scene.add(town, drones);
  const clear = new THREE.Color();
  const ahead = new THREE.Vector3();

  return {
    texture: target.texture,
    frame,
    uniforms: { uShine },
    resize(width, height) {
      if (target.width !== width || target.height !== height) target.setSize(width, height);
    },
    render(renderer, camera) {
      // 明るさをそのまま持つ描画先を使えない端末では、映り込みなしの海にする
      const { extensions } = renderer;
      if (
        !extensions.has('EXT_color_buffer_float') &&
        !extensions.has('EXT_color_buffer_half_float')
      ) {
        return false;
      }
      // 水平線の画面での高さ（NDC）。これより上に海は無い。カメラが傾いているときは画面全体を持つ
      camera.getWorldDirection(ahead);
      ahead.y = 0;
      if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, -1);
      ahead.normalize().transformDirection(camera.matrixWorldInverse);
      const p = camera.projectionMatrix.elements;
      const horizon = ahead.z < -1e-3 ? (p[5]! * ahead.y + p[9]! * ahead.z) / -ahead.z : 1;
      const rolled = Math.abs(camera.matrixWorld.elements[1]!) > 0.01;
      if (horizon <= -1 && !rolled) return false;
      frame.z = rolled ? 1.1 : Math.min(1.1, horizon);
      uTexel.value = (2 * MARGIN_X) / (p[0]! * target.width);
      // 位置と色の中身が変わった回だけ送り直す
      at.version = o.positions.version;
      color.version = o.colors.version;

      const { autoClear } = renderer;
      const previous = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      renderer.getClearColor(clear);
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
      renderer.setClearColor(clear, alpha);
      return true;
    },
    dispose() {
      for (const mesh of [town, drones]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      target.dispose();
    },
  };
}
