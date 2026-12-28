import * as THREE from 'three';
import { DITHER, TO_SCREEN } from './glsl';
import { HAZE_M, SKY_LOOKUP, WAVE_LAYERS } from './optics';
import type { Reflections, SharedUniforms } from './reflections';
import { WAVE_RANGE } from './waves';

/**
 * 空と海。画面を水平線で 2 つに分け、視線の向きから塗る。上は空、下は y = 0 の海面との交点の色。
 * 板やドームの端が無いので、カメラがどの高さ・どの向きでも水平線まで途切れない。
 *
 * 画面いっぱいに塗るので、1 画素あたりの計算が描画の重さのほとんどを決める。空と、波の無い海（軽量モード）は
 * 画面の上でなめらかに変わるだけなので、画面に張った網の点で色を求め、画素では間をつなぐだけにする。
 * 画素ごとに計算するのは、波のある海だけ
 */

/**
 * 画面に張る網の、横と縦の分割数。縦は空と海のそれぞれの分で、水平線に近い行ほど細かくする。
 * 縦横とも 10 倍細かい網で描いた色との差は、平均で画面の 0.05 段（1 段 = 1/255）以下、1 段を超える画素は 1% 未満
 */
const COLUMNS = 48;
const ROWS = 56;

/** 網の点を画面に置き、その点の視線の向き（長さは 1 でない）を返す */
const PLACE = /* glsl */ `
invariant gl_Position; // 空と海の境目に、隙間も重なりも作らない
vec3 place() {
  // 画面の位置 (x, y) の視線の向きは right x + top y + middle。投影行列を逆にたどるので、
  // 画面の中心をずらした投影（setViewOffset）にも合う
  mat3 back = transpose(mat3(viewMatrix)); // 回転の逆は転置
  vec3 right = back[0] / projectionMatrix[0][0];
  vec3 top = back[1] / projectionMatrix[1][1];
  vec3 middle = right * projectionMatrix[2][0] + top * projectionMatrix[2][1] - back[2];
  // 高さの成分が 0 になる直線が水平線。画面の中心から角までは 1.42 なので、1.5 まで塗れば覆える
  vec2 tilt = vec2(right.y, top.y);
  float steep = max(length(tilt), 1e-5);
  vec2 up = length(tilt) > 1e-5 ? tilt / steep : vec2(0.0, 1.0);
  float horizon = clamp(-middle.y / steep, -1.5, 1.5);
  vec2 p = up * mix(horizon, 1.5 * position.z, position.y) + vec2(up.y, -up.x) * (position.x * 1.5);
  gl_Position = vec4(p, 0.0, 1.0);
  return right * p.x + top * p.y + middle;
}
`;

/** 波のある海と無い海が共用する式 */
const SEA = /* glsl */ `
uniform vec3 uGlow; // 機体群の光の平均色 × 強さ
/** 編隊の中心 m */
const vec3 SHOW = vec3(0.0, 60.0, 0.0);
uniform vec3 uDeep; // 水の中から返る光（深い所の色）。映り込みの無い分だけ見える

/** 視線 d に沿った海面までの距離 m */
float reach(vec3 d) {
  return max(cameraPosition.y, 0.5) / max(-d.y, 1e-5);
}
/** もやを通って届く光の割合。近い海にはもやを掛けない */
float airAt(float far) {
  return exp(min(400.0 - far, 0.0) / ${HAZE_M.toFixed(1)});
}
/**
 * フレネル（Schlick の近似、水の正面の反射率 0.02）。facing は視線と波の面の余弦。
 * 浅い角度ではこちらを向いた波の面だけが見えるので、粗さの分だけ立てる
 */
float fresnelAt(float facing, float rough) {
  float graze = 1.0 - min(sqrt(facing * facing + 1.6 * rough), 1.0);
  float g2 = graze * graze;
  return 0.02 + 0.98 * g2 * g2 * graze;
}
/** もやに散った機体群の光の強さ。編隊の中心と視線の離れが小さいほど明るく、中心が真後ろなら 0 */
float glowInHaze(vec3 d) {
  vec3 to = SHOW - cameraPosition;
  float t = dot(to, d);
  float all = dot(to, to);
  return 0.011 * (0.5 + 0.5 * t / sqrt(all + 1.0)) / (1.0 + max(all - t * t, 0.0) / 4200.0);
}
/**
 * 機体群全体の照り返し。広い光源として、編隊の下から手前へ淡く広がる。z = 平らな海面の点 p での強さの対数、
 * xy = 波の傾き（x, z）1 あたりの、その変化。mirror は 1 機ずつの映り込みの強さ
 */
vec3 sheenAt(vec2 p, vec3 d, float rough, float mirror) {
  vec3 h = normalize(normalize(SHOW - vec3(p.x, 0.0, p.y)) - d);
  vec2 ahead = d.xz / max(length(d.xz), 1e-4);
  vec2 side = vec2(-ahead.y, ahead.x);
  vec2 z = vec2(dot(h.xz, side), dot(h.xz, ahead)) / h.y;
  // 編隊は横に広いので、横（視線と直角）の向きには広く受ける。0.05 は幅 90m の編隊を手前の海から見た広がり。
  // 1 機ずつの映り込みが無いときは、水平線の側の端がくっきり切れて見えるので、奥行きの広がりを狭める（見た目）
  vec2 lobe = 2.0 * (rough + vec2(0.05, 0.012));
  lobe.y = mix(0.012, lobe.y, mirror);
  vec2 k = z / lobe;
  return vec3(-2.0 * (k.x * side + k.y * ahead), -dot(z, k));
}
/** 照り返しの強さ。1 機ずつの映り込みがある間は弱くする（見た目） */
float sheenPower(float mirror) {
  return mix(0.25, 0.06, mirror);
}
/**
 * 編隊に照らされた水の色。z = 平らな海面の点 p での強さ、xy = 波の傾き 1 あたりの、その変化。
 * 編隊のほうへ傾いた波の面を明るくして、上から見ても海面だと分かるようにする（見た目）
 */
vec3 litAt(vec2 p) {
  vec3 to = SHOW - vec3(p.x, 0.0, p.y);
  float lit = 0.014 * 3600.0 / dot(to, to);
  return vec3(10.0 * lit * normalize(to).xz, lit);
}
`;

const SMOOTH_VERTEX = /* glsl */ `
uniform sampler2D tWaves;
varying vec3 vColor; // 画面の値（sRGB）
${SKY_LOOKUP}
${WAVE_LAYERS}
${TO_SCREEN}
${PLACE}
${SEA}
/** 薄い雲の濃淡（空の明るさに掛ける）。低い空ほど横に長い帯に見える */
float cloudsAt(vec3 d) {
  // 一定の高さの雲の層を見上げる形。0.07 は、低い空で模様が限りなく細かくなるのを止める分（見た目）
  vec2 q = d.xz / (d.y + 0.07);
  float cloud = texture2D(tWaves, q * vec2(0.040, 0.075) + 0.13).b * 0.65
    + texture2D(tWaves, q.yx * vec2(0.17, 0.11) + 0.4).b * 0.35;
  return 1.0 + 1.2 * (cloud - 0.5) * smoothstep(0.0, 0.06, d.y) * smoothstep(0.75, 0.1, d.y);
}
/** 波を描かない海。傾きは全部、粗さとして扱う */
vec3 flatSea(vec3 d) {
  float far = reach(d);
  float rough = roughness(vec3(0.0));
  float fresnel = fresnelAt(-d.y, rough);
  vec2 p = cameraPosition.xz + d.xz * far;
  float show = fresnel * sheenPower(0.0) * exp(sheenAt(p, d, rough, 0.0).z) + litAt(p).z;
  vec3 sea = mix(uDeep, skyAt(vec3(d.x, sqrt(d.y * d.y + 3.0 * rough), d.z)), fresnel) + uGlow * show;
  return mix(skyAt(vec3(d.x, 0.0, d.z)), sea, airAt(far));
}
void main() {
  vec3 d = normalize(place());
  vec3 c = position.z > 0.0 ? skyAt(d) * cloudsAt(d) : flatSea(d);
  vColor = toScreen(c + uGlow * glowInHaze(d));
}
`;

const SMOOTH_FRAGMENT = /* glsl */ `
varying vec3 vColor;
${DITHER}
void main() {
  gl_FragColor = vec4(vColor + dither(), 1.0);
}
`;

/** 波のある海で、頂点から画素へ渡す値。波の細かい傾きのほかは、どれも画面の上でなめらかに変わる */
const WAVES_SHARED = /* glsl */ `
uniform sampler2D tWaves;
uniform float uMirror; // 映り込みの強さ。0 なら読まない
varying vec3 vRay;
varying vec4 vWave; // 3 つの波を絵として描く割合、描かない波の傾きの分散
varying vec4 vHaze; // 遠くの海が溶け込む水平線の空の色、もやを通って届く光の割合
varying vec2 vSoft; // 風の当たり方の大きなむら、もやに散った機体群の光
varying vec3 vSheen; // sheenAt
varying vec3 vLit; // litAt
`;

const WAVES_VERTEX = /* glsl */ `
${WAVES_SHARED}
${SKY_LOOKUP}
${WAVE_LAYERS}
${PLACE}
${SEA}
void main() {
  vRay = place();
  vec3 d = normalize(vRay);
  float far = reach(d);
  vec2 p = cameraPosition.xz + d.xz * far;
  // 1 画素が奥行きの方向に覆う長さより細かくなった波は描かず、傾きのばらつき（粗さ）へ回す
  vec3 keep = waveKeep(uPixel * far / max(-d.y, 1e-5));
  vWave = vec4(keep, roughness(keep));
  vHaze = vec4(skyAt(vec3(d.x, 0.0, d.z)), airAt(far));
  vSoft = vec2(texture2D(tWaves, p / 830.0 + 0.2).b, glowInHaze(d));
  vSheen = sheenAt(p, d, vWave.w, uMirror);
  vLit = litAt(p);
}
`;

const WAVES_FRAGMENT = /* glsl */ `
${WAVES_SHARED}
uniform mat4 projectionMatrix;
uniform highp sampler2D tMirror;
uniform vec3 uFrame; // 映り込みの絵の範囲（NDC）：横の半幅・下端・上端
uniform float uTime; // 秒
${SKY_LOOKUP}
${WAVE_LAYERS}
${TO_SCREEN}
${DITHER}
${SEA}
/** 波の画像を、大きさ size m・速さ drift m/s で敷く。xy = 傾き（標準偏差 1）、z = 大きくゆるい濃淡 */
vec3 waves(vec2 p, float size, vec2 drift) {
  // 係数は、画像の値を傾きに直す分（waves.ts の byte() の逆）
  return (texture2D(tWaves, (p + drift * uTime) / size).xyz - vec3(0.50196, 0.50196, 0.0))
    * vec3(${((255 / 127) * WAVE_RANGE).toFixed(4)}, ${((255 / 127) * WAVE_RANGE).toFixed(4)}, 1.0);
}
void main() {
  vec3 d = normalize(vRay);
  float down = max(-d.y, 1e-5); // 見下ろす角の正弦
  vec2 p = cameraPosition.xz + d.xz * reach(d);
  vec3 keep = vWave.xyz;
  float rough = vWave.w;
  vec2 slope = vec2(0.0);
  if (keep.x > 0.01) slope += waves(p, WAVE_SIZE.x, vec2(-1.1, 0.35)).xy * WAVE_TILT.x * keep.x;
  if (keep.y > 0.01) slope += waves(vec2(p.y, -p.x), WAVE_SIZE.y, vec2(0.42, 0.27)).yx * vec2(-1.0, 1.0) * WAVE_TILT.y * keep.y;
  if (keep.z > 0.01) {
    vec3 swell = waves(p, WAVE_SIZE.z, vec2(-1.9, -0.8));
    slope += swell.xy * WAVE_TILT.z * keep.z;
    // 風の当たる所と凪いだ所。大小 2 つのむらで、波の強さを 0.5〜1.6 倍に変える（見た目）
    slope *= 0.5 + 1.1 * smoothstep(0.3, 0.7, vSoft.x * 0.6 + swell.z * 0.4);
  }
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float fresnel = fresnelAt(max(dot(n, -d), 0.0), rough);

  vec3 r = reflect(d, n);
  // 向こうへ倒れた面の反射は水平より下を向くが、実際には手前の波に隠れるか、隣の波がさらに上の空を映す。
  // 地平の色がそのまま点々と出ないよう、反射の仰角を視線の俯角の 0.6 倍より下げない（平らな面の角度は変えない）
  r.y = sqrt(r.y * r.y + down * down) - 0.4142 * down;
  vec3 light = skyAt(vec3(r.x, sqrt(r.y * r.y + 3.0 * rough), r.z));
  vec3 lifted = vec3(0.0);
  if (uMirror > 0.0) {
    // 傾いた面で反射した先を灯の辺りまで伸ばし、海面で折り返して、画面のどこに当たるかを求める
    float run = max(-dot(p, d.xz) / max(length(d.xz), 1e-4), 200.0);
    vec3 to = r * (run / max(length(r.xz), 0.05));
    vec3 v = mat3(viewMatrix) * vec3(p.x + to.x - cameraPosition.x, -to.y - cameraPosition.y, p.y + to.z - cameraPosition.z);
    vec2 ndc = (vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * v.xy + projectionMatrix[2].xy * v.z) / max(-v.z, 1e-3);
    vec4 lamps = texture2D(tMirror, vec2(ndc.x / uFrame.x * 0.5 + 0.5, (ndc.y - uFrame.y) / (uFrame.z - uFrame.y)));
    light = light * (1.0 - min(lamps.a, 1.0)) + lamps.rgb * uMirror;
    // 真上から見ると反射率は 0.02 しかなく、編隊の映り込みがほとんど消える。灯の映り込みだけ、0.07 より下げない（見た目）
    lifted = lamps.rgb * uMirror * max(0.07 - fresnel, 0.0);
  }
  float sheen = fresnel * sheenPower(uMirror) * exp(min(vSheen.z + dot(vSheen.xy, slope), 0.0));
  float lit = max(vLit.z + dot(vLit.xy, slope), 0.0);
  vec3 sea = mix(uDeep, light, fresnel) + lifted + uGlow * (sheen + lit);
  gl_FragColor = vec4(toScreen(mix(vHaze.rgb, sea, vHaze.a) + uGlow * vSoft.y) + dither(), 1.0);
}
`;

/** 網の点と三角形。前半が空、後半が海。x は水平線に沿う向き、y は 0 が水平線・1 が画面の外、z は空なら 1・海なら -1 */
function makeNet() {
  const position: number[] = [];
  const index: number[] = [];
  for (const side of [1, -1]) {
    const base = position.length / 3;
    for (let row = 0; row <= ROWS; row++) {
      for (let column = 0; column <= COLUMNS; column++) {
        position.push((2 * column) / COLUMNS - 1, (row / ROWS) ** 2, side);
      }
    }
    for (let row = 0; row < ROWS; row++) {
      for (let column = 0; column < COLUMNS; column++) {
        const a = base + row * (COLUMNS + 1) + column;
        const b = a + COLUMNS + 1;
        index.push(a, a + 1, b + 1, a, b + 1, b);
      }
    }
  }
  return {
    position: new THREE.BufferAttribute(new Float32Array(position), 3),
    index: new THREE.BufferAttribute(new Uint16Array(index), 1),
  };
}

export function createBackdrop(o: {
  waves: THREE.Texture;
  reflections: Pick<Reflections, 'texture' | 'frame'>;
  shared: SharedUniforms;
}) {
  const net = makeNet();
  const half = net.index.count / 2;
  const uniforms = {
    ...o.shared,
    tWaves: { value: o.waves },
    tMirror: { value: o.reflections.texture },
    uFrame: { value: o.reflections.frame },
    uMirror: { value: 1 },
    uGlow: { value: new THREE.Vector3() },
    uDeep: { value: new THREE.Vector3() },
  };
  const layer = (vertexShader: string, fragmentShader: string) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', net.position);
    geometry.setIndex(net.index);
    geometry.boundingSphere = new THREE.Sphere();
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return mesh;
  };
  const sea = layer(WAVES_VERTEX, WAVES_FRAGMENT);
  sea.geometry.setDrawRange(half, half);
  const smooth = layer(SMOOTH_VERTEX, SMOOTH_FRAGMENT);
  const setLite = (on: boolean) => {
    sea.visible = !on;
    smooth.geometry.setDrawRange(0, on ? 2 * half : half);
  };
  setLite(false);
  return {
    /** 波のある海。軽量モードでは描かない */
    sea,
    /** 空。軽量モードでは、波の無い海も一緒に描く */
    smooth,
    uniforms,
    /** 波と映り込みの無い海にする（true）か戻す（false）。どちらの材料も最初に用意するので、切り替えで止まらない */
    setLite,
    dispose() {
      for (const { geometry, material } of [sea, smooth]) {
        geometry.dispose();
        material.dispose();
      }
    },
  };
}
