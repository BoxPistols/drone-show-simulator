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

/** 頂点と画素の両方で使う、筋の横の広がり */
const SPREAD = /* glsl */ `
uniform float uTexel; // 描画先の 1 画素が横に見込む角度
/**
 * 海面の点での筋の横の広がり m。x = 灯の大きさの分、y = 波の横向きの傾きによるにじみの分。
 * seen・lit は、その点から目・灯までの距離 m。横に q だけずれた点が灯を映すには q ÷ mix(eye, high, t) の傾きが要る。
 * 2.6 は、(1 - 横²)² の形の標準偏差を正規分布に合わせる倍数。SIDEWAYS は浅い角度で見るときだけ効かせる
 */
vec2 spread(float size, float seen, float lit, float eye, float high, float s) {
  float t = seen / (seen + lit);
  return vec2(0.5 * size * t, 2.6 * mix(SIDEWAYS, 1.0, eye / seen) * s * mix(eye, high, t));
}
/** 筋の半幅 m。描画先の画素より細くはしない（広げた分は、明るさのほうを下げる） */
float halfWidth(vec2 w, float seen) {
  return max(w.x + w.y, uTexel * seen);
}
`;

const VERTEX = /* glsl */ `
attribute vec3 aAt; // 灯の位置 m
attribute vec3 aColor; // 線形 RGB
#ifdef DRONES
  const vec4 aShape = vec4(1.6, 0.0, 0.0, 0.0);
#else
  attribute vec4 aShape; // 直径（街並みの帯なら幅）m、明滅のずれ、航路、街並みの帯なら 1
#endif
uniform vec3 uFrame; // 描画先の範囲（NDC）：横の半幅・下端・上端
uniform float uBlink;
uniform float uShine;
varying vec3 vLight;
varying vec4 vSea; // 目の真下から海面の点までの距離、筋の中心線からの横のずれ、灯の真下までの距離、灯の高さ（m）
varying vec4 vBeam; // 直径（街並みの帯なら幅）m、筋の両端の傾き（手前・奥）、街並みの帯なら 1
${WAVE_LAYERS}
${SHIP_DRIFT}
${SPREAD}
/** 筋を描く範囲。必要な傾きが、傾きの標準偏差のこの倍数になる所まで */
const float CUT = 3.0;
void main() {
  vec3 at = aAt;
  vec3 drift = shipDrift(aShape.z);
  at.xz += drift.xy;
  float eye = max(cameraPosition.y, 0.5);
  float high = max(at.y, 0.2);
  vec2 to = at.xz - cameraPosition.xz;
  float far = length(to);
  vec2 dir = far > 0.01 ? to / far : vec2(0.0, 1.0);
  bool band = aShape.w > 0.5;
  bool tip = position.y < 0.5;

  // 平らな海なら映る所での、波の傾きのばらつき。奥ほど波が細かくなるので、奥の端は描かない波の全部で取る
  float mirror = far * eye / (eye + high);
  float calm = sqrt(roughness(waveKeep(uPixel * (mirror * mirror + eye * eye) / eye * 1.5)));
  float rough = sqrt(roughness(vec3(0.0)));
  // 端の位置 x。必要な傾きは tan((目の仰角 - 灯の仰角) / 2) なので、それがちょうど k になる所は 2 次式で求まる
  float k = CUT * (tip ? -rough : calm);
  float turn = 2.0 * k / (1.0 - k * k); // tan(2 atan k)
  float b = eye + high + turn * far;
  float x = (b - sqrt(b * b - 4.0 * turn * eye * (far - turn * high))) / (2.0 * turn);
  if (band && tip) x = far;

  // 街並みの帯は、隣の帯と三角形の重みで重ねてつなぐ。半幅を帯の間隔と同じにすると、重みの合計がどこでも 1 になる
  float seen = length(vec2(x, eye));
  float wide = band
    ? aShape.x * x / far
    : halfWidth(spread(aShape.x, seen, length(vec2(far - x, high)), eye, high, abs(k) / CUT), seen);
  vec2 p = cameraPosition.xz + dir * x + vec2(-dir.y, dir.x) * position.x * wide;

  vec4 clip = projectionMatrix * viewMatrix * vec4(p.x, 0.0, p.y, 1.0);
  gl_Position = vec4(clip.x / uFrame.x, (clip.y * 2.0 - (uFrame.y + uFrame.z) * clip.w) / (uFrame.z - uFrame.y), 0.0, clip.w);
  float wave = 0.5 + 0.5 * sin(6.2831853 * (uTime / 3.0 + aShape.y));
  float blink = aShape.y > 0.0 ? mix(1.0, 0.06 + 0.94 * wave * wave, uBlink) : 1.0;
  vLight = aColor * uShine * blink * drift.z;
  vSea = vec4(x, position.x * wide, far, high);
  vBeam = vec4(aShape.x, CUT * calm, CUT * rough, aShape.w);
}
`;

const FRAGMENT = /* glsl */ `
varying vec3 vLight;
varying vec4 vSea;
varying vec4 vBeam;
${WAVE_LAYERS}
${SPREAD}
/** 正規分布の累積の近似 */
float below(float t) {
  return 1.0 / (1.0 + exp(-1.7 * t));
}
void main() {
  float eye = max(cameraPosition.y, 0.5);
  float high = vSea.w;
  float seen = length(vec2(vSea.x, eye));
  float lit = length(vec2(vSea.z - vSea.x, high));
  vec2 down = vec2(vSea.x, eye) / seen; // 見下ろす角の余弦と正弦
  vec2 up = vec2(vSea.z - vSea.x, high) / lit; // 灯を見上げる角の余弦と正弦
  float s2 = roughness(waveKeep(uPixel * seen / down.y));
  float s = sqrt(s2);
  // 灯がちょうど映る面の傾き
  float need = (up.x - down.x) / (up.y + down.y);
  if (vBeam.w > 0.5) {
    // 街並み：地平から屋根までのどこかを映す割合。空を隠す分を A に持つ
    float level = (1.0 - down.x) / down.y;
    float weight = max(1.0 - abs(vSea.y) * vSea.z / (vBeam.x * vSea.x), 0.0);
    float cover = (1.0 - below(need / s) / below(level / s)) * weight;
    gl_FragColor = vec4(vLight * cover, cover);
    return;
  }
  vec2 w = spread(vBeam.x, seen, lit, eye, high, s);
  float wide = halfWidth(w, seen);
  float across = vSea.y / wide;
  float side = max(1.0 - across * across, 0.0);
  // Cox-Munk（1954）のきらめきの式。光の強さ × 傾きの確率 ÷ (4 × 灯までの距離² × 見下ろす角の正弦)。灯そのものより明るくはしない
  float power = 0.7854 * vBeam.x * vBeam.x * POWER * w.y / wide;
  float glint = power * exp(-need * need / (2.0 * s2)) / (25.1327 * s2 * lit * lit * down.y);
  float ends = 1.0 - smoothstep(0.7, 1.0, abs(need) / (need > 0.0 ? vBeam.y : vBeam.z));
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
  /** シェーダーの準備を始める（終わるのは待たない） */
  compile(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void;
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
 * 街の灯は 1.2km 以上離れて弱まるので、岸の近くの筋が見える程度まで大きくする
 */
const DRONE_POWER = 4;
const LAMP_POWER = 60;
/** 機体の筋の横のにじみの倍率（見た目）。式のとおり（1）だと 660 本が溶け合って 1 枚の板に見えるので、1 機ずつの筋が分かる細さにする */
const DRONE_SIDEWAYS = 0.35;

/** 筋 1 本 = 四角形 1 枚。角の x は横、y は 0 が遠い端・1 が近い端 */
const CORNERS = [-1, 0, 1, 0, 1, 1, -1, 1] as const;
const TRIANGLES = [0, 1, 2, 0, 2, 3] as const;

/** 灯 1 つずつの値（size 個で 1 組）を、四角形の 4 つの角へ同じ値で並べる */
function toCorners(from: ArrayLike<number>, size: number, to: Float32Array) {
  let i = 0;
  for (let lamp = 0; i < to.length; lamp += size) {
    for (let corner = 0; corner < 4; corner++) {
      for (let k = 0; k < size; k++) to[i++] = from[lamp + k]!;
    }
  }
}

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

  // インスタンス描画（四角形 1 枚を使い回す書き方）は、GPU の無い環境では 1 本ごとに描画の準備をやり直して遅いので、
  // 全部の筋の角を 1 つの並びにする
  const make = (
    lamps: Record<string, readonly [values: ArrayLike<number>, size: number]>,
    count: number,
    shine: THREE.IUniform<number>,
    defines: Record<string, string>
  ) => {
    const geometry = new THREE.BufferGeometry();
    const corners = Float32Array.from({ length: count * 8 }, (_, i) => CORNERS[i % 8]!);
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 2));
    for (const [name, [values, size]] of Object.entries(lamps)) {
      const array = new Float32Array(count * 4 * size);
      toCorners(values, size, array);
      geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    const index = Uint16Array.from(
      { length: count * 6 },
      (_, i) => Math.floor(i / 6) * 4 + TRIANGLES[i % 6]!
    );
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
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

  const drones = make(
    { aAt: [o.positions.array, 3], aColor: [o.colors.array, 3] },
    o.count,
    { value: 1 },
    { DRONES: '', POWER: DRONE_POWER.toFixed(1), SIDEWAYS: DRONE_SIDEWAYS.toFixed(2) }
  );
  /** 機体の位置か色が変わった回だけ、筋の並びへ写す */
  const follow = (name: string, from: THREE.BufferAttribute) => {
    const to = drones.geometry.getAttribute(name) as THREE.BufferAttribute;
    to.setUsage(THREE.DynamicDrawUsage);
    let seen = from.version;
    return () => {
      if (seen === from.version) return;
      seen = from.version;
      toCorners(from.array, 3, to.array as Float32Array);
      to.needsUpdate = true;
    };
  };
  const updates = [follow('aAt', o.positions), follow('aColor', o.colors)];

  const lamps = o.city.lights.filter((l) => l.streak > 0);
  const uShine = { value: 1 };
  const town = make(
    {
      aAt: [
        [...o.bands.flatMap((b) => [b.x, b.height, b.z]), ...lamps.flatMap((l) => [l.x, l.y, l.z])],
        3,
      ],
      aColor: [
        [
          ...o.bands.flatMap((b) => [...b.color]),
          ...lamps.flatMap((l) => l.color.map((v) => v * l.streak)),
        ],
        3,
      ],
      aShape: [
        [
          ...o.bands.flatMap((b) => [b.width, 0, 0, 1]),
          ...lamps.flatMap((l) => [l.size, l.blink, l.route, 0]),
        ],
        4,
      ],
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
    compile(renderer, camera) {
      renderer.compile(scene, camera);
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
      for (const update of updates) update();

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
