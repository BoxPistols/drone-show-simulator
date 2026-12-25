import * as THREE from 'three';
import { DITHER, TO_SCREEN } from './glsl';
import { GROUND_M } from './groundLights';
import { HAZE_M, SKY_LOOKUP, WAVE_LAYERS } from './optics';
import type { Reflections, SharedUniforms } from './reflections';
import { WAVE_RANGE } from './waves';

/**
 * 空と海。画面を水平線で 2 つに分け、画素ごとの視線の向きから塗る。上は空、下は y = 0 の海面との交点の色。
 * 板やドームの端が無いので、カメラがどの高さ・どの向きでも水平線まで途切れない。
 *
 * 1 枚の中で if で描き分けないのは、GPU の無い環境の描画が if の両側を計算し、空の画素でも海の分の時間が
 * かかるため。軽量モードで使わない波・雲・映り込みも、同じ理由で if ではなく LITE の組み立てで外す
 */

const VERTEX = /* glsl */ `
varying vec3 vRay;
invariant gl_Position; // 空と海の境目に、隙間も重なりも作らない
void main() {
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
#ifdef SKY
  float end = 1.5;
#else
  float end = -1.5;
#endif
  vec2 p = up * mix(horizon, end, position.y) + vec2(up.y, -up.x) * (position.x * 1.5);
  vRay = right * p.x + top * p.y + middle;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

/** 波の画像の値を傾きに直す係数（waves.ts の byte() の逆） */
const DECODE = ((255 / 127) * WAVE_RANGE).toFixed(4);

const FRAGMENT = /* glsl */ `
varying vec3 vRay;
uniform mat4 projectionMatrix;
uniform sampler2D tWaves;
uniform highp sampler2D tShore;
uniform sampler2D tTown;
uniform highp sampler2D tMirror;
uniform vec3 uFrame; // 映り込みの絵の範囲（NDC）：横の半幅・下端・上端
uniform float uTime; // 秒
uniform float uMirror; // 映り込みの強さ。0 なら読まない
uniform float uTownLight; // 陸の灯の強さ
uniform vec3 uGlow; // 機体群の光の平均色 × 強さ
${SKY_LOOKUP}
${WAVE_LAYERS}
${TO_SCREEN}
${DITHER}

/** 編隊の中心 m */
const vec3 SHOW = vec3(0.0, 60.0, 0.0);
/** 陸の灯の画像 1 枚を敷く長さ m */
const float GROUND = ${GROUND_M.toFixed(1)};

vec2 waves(vec2 p, float size, vec2 drift) {
  return (texture2D(tWaves, (p + drift * uTime) / size).xy - 0.50196) * ${DECODE};
}

/** 薄い雲の濃淡（空の明るさに掛ける）。低い空ほど横に長い帯に見える */
float cloudsAt(vec3 d) {
#ifdef LITE
  return 1.0;
#else
  // 一定の高さの雲の層を見上げる形。0.07 は、低い空で模様が限りなく細かくなるのを止める分（見た目）
  vec2 q = d.xz / (d.y + 0.07);
  float cloud = texture2D(tWaves, q * vec2(0.040, 0.075) + 0.13).b * 0.65
    + texture2D(tWaves, q.yx * vec2(0.17, 0.11) + 0.4).b * 0.35;
  return 1.0 + 1.2 * (cloud - 0.5) * smoothstep(0.0, 0.06, d.y) * smoothstep(0.75, 0.1, d.y);
#endif
}

/**
 * 岸より奥の地面。低い目の高さでは建物の足元に隠れ、上から見ると通りの灯の並びが見える。
 * share は街の灯の割合、down は見下ろす角の正弦
 */
vec3 landAt(vec2 p, vec3 haze, float share, float down, vec2 dx, vec2 dy) {
  // 人家の無い岬は、林で少し暗い
  vec3 ground = vec3(0.0035, 0.0036, 0.0042) * (0.5 + 0.5 * share) + haze * 0.05;
  // 街灯は点の光なので、浅い角度で見るほど、画面の同じ広さに入る数が 1/正弦 で増える。
  // 0.1 は、浅い角度で手前の建物に隠れる分。見下ろす角 40 度のときに、灯の画像のとおりの明るさにする（見た目）
  share *= 0.74 / (down + 0.1);
#ifdef LITE
  return ground + vec3(0.0043, 0.0033, 0.0023) * uTownLight * share; // 灯の画像の平均の明るさ
#else
  if (share < 0.01) return ground;
  // 向きの違う 2 枚を街区ごとに選び、通りの列が地平まで一直線に続かないようにする。
  // 選ぶ形と街の濃淡には、波の画像のゆるい濃淡（B）を大きく引き伸ばして使う
  vec2 area = vec2(texture2D(tWaves, p / 2600.0).b, texture2D(tWaves, p.yx / 7100.0).b);
  vec2 turned = vec2(0.86 * p.x + 0.51 * p.y, 0.86 * p.y - 0.51 * p.x);
  vec3 lamps = mix(
    texture2DGradEXT(tTown, p / GROUND, dx / GROUND, dy / GROUND).rgb,
    texture2DGradEXT(tTown, turned / (GROUND * 1.27), dx / GROUND, dy / GROUND).rgb,
    smoothstep(0.47, 0.53, area.x)
  );
  float dense = smoothstep(0.3, 0.7, area.y);
  return ground + lamps * uTownLight * share * (0.25 + 0.75 * dense);
#endif
}

vec3 seaAt(vec3 d) {
  float eye = max(cameraPosition.y, 0.5);
  float down = max(-d.y, 1e-5); // 見下ろす角の正弦
  float far = eye / down; // 視線に沿った海面までの距離 m
  vec2 p = cameraPosition.xz + d.xz * far;
  // 近い海にはもやを掛けず、空の表を引く回数を減らす
  float air = exp(min(400.0 - far, 0.0) / ${HAZE_M.toFixed(1)});
  vec3 haze = far > 400.0 ? skyAt(vec3(d.x, 0.0, d.z)) : vec3(0.0);

  float foot = uPixel * far / down; // 1 画素が奥行きの方向に覆う長さ m
  vec2 ahead = d.xz / max(length(d.xz), 1e-4);

  // 手前の岸と奥の端の間なら地面。近い海では調べない
  float out2 = dot(p, p);
  if (out2 > 1.2e6) {
    vec3 land = texture2D(tShore, vec2(atan(p.x, -p.y) * 0.15915494 + 0.5, 0.5)).rgb;
    vec2 edge = land.xy * land.xy * 1.0e6; // km → m の 2 乗
    if (out2 > edge.x && out2 < edge.y) {
      return mix(haze, landAt(p, haze, land.z, down, vec2(-ahead.y, ahead.x) * uPixel * far, ahead * foot), air);
    }
  }

  // 波の傾き。1 画素より細かくなった波は傾きとして描かず、傾きのばらつき（粗さ）へ回す
#ifdef LITE
  float rough = roughness(vec3(0.0));
  const vec2 slope = vec2(0.0);
  const vec3 n = vec3(0.0, 1.0, 0.0);
#else
  vec3 keep = waveKeep(foot);
  float rough = roughness(keep);
  vec2 slope = vec2(0.0);
  if (keep.x > 0.01) slope += waves(p, WAVE_SIZE.x, vec2(-1.1, 0.35)) * WAVE_TILT.x * keep.x;
  if (keep.y > 0.01) slope += waves(vec2(p.y, -p.x), WAVE_SIZE.y, vec2(0.42, 0.27)).yx * vec2(-1.0, 1.0) * WAVE_TILT.y * keep.y;
  if (keep.z > 0.01) slope += waves(p, WAVE_SIZE.z, vec2(-1.9, -0.8)) * WAVE_TILT.z * keep.z;

  if (uWaves > 2.5 && keep.z > 0.01) {
    // 風の当たる所と凪いだ所。大きくゆるい濃淡 2 つで、波の強さを 0.5〜1.6 倍に変える（見た目）
    float gust = texture2D(tWaves, p / 830.0 + 0.2).b * 0.6 + texture2D(tWaves, p.yx / 310.0).b * 0.4;
    slope *= 0.5 + 1.1 * smoothstep(0.3, 0.7, gust);
  }
  vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y));
#endif
  // フレネル（Schlick の近似、水の正面の反射率 0.02）。浅い角度ではこちらを向いた波の面だけが見えるので、粗さの分だけ立てる
  float facing = max(dot(n, -d), 0.0);
  facing = sqrt(facing * facing + 1.6 * rough);
  float graze = 1.0 - min(facing, 1.0);
  float fresnel = 0.02 + 0.98 * graze * graze * graze * graze * graze;

  vec3 r = reflect(d, n);
  // 向こうへ倒れた面の反射は水平より下を向くが、実際には手前の波に隠れるか、隣の波がさらに上の空を映す。
  // 地平の色がそのまま点々と出ないよう、反射の仰角を視線の俯角の 0.6 倍より下げない（平らな面の角度は変えない）
  r.y = sqrt(r.y * r.y + down * down) - 0.4142 * down;
  vec3 light = skyAt(vec3(r.x, sqrt(r.y * r.y + 3.0 * rough), r.z));
  vec3 lifted = vec3(0.0);

#ifndef LITE
  if (uMirror > 0.0) {
    // 傾いた面で反射した先を灯の辺りまで伸ばし、海面で折り返して、画面のどこに当たるかを求める
    float reach = max(-dot(p, ahead), 200.0);
    vec3 to = r * (reach / max(length(r.xz), 0.05));
    vec3 v = mat3(viewMatrix) * vec3(p.x + to.x - cameraPosition.x, -to.y - cameraPosition.y, p.y + to.z - cameraPosition.z);
    vec2 ndc = (vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * v.xy + projectionMatrix[2].xy * v.z) / max(-v.z, 1e-3);
    vec4 lamps = texture2D(tMirror, vec2(ndc.x / uFrame.x * 0.5 + 0.5, (ndc.y - uFrame.y) / (uFrame.z - uFrame.y)));
    light = light * (1.0 - min(lamps.a, 1.0)) + lamps.rgb * uMirror;
    // 真上から見ると反射率は 0.02 しかなく、編隊の映り込みがほとんど消える。灯の映り込みだけ、0.07 より下げない（見た目）
    lifted = lamps.rgb * uMirror * max(0.07 - fresnel, 0.0);
  }
#endif

  // 水の中から返る光（深い所の色）。映り込みの無い分だけ見える
  vec3 sea = mix(vec3(0.0013, 0.0023, 0.0035), light, fresnel) + lifted;

  // 機体群全体の照り返し：広い光源として、編隊の下から手前へ淡く広がる。1 機ずつの映り込みがある間は弱くする
  vec3 toShow = SHOW - vec3(p.x, 0.0, p.y);
  float near2 = dot(toShow, toShow);
  vec3 h = normalize(toShow / sqrt(near2) - d);
  vec2 z = h.xz / h.y + slope;
  // 編隊は横に広いので、横（視線と直角）の向きには広く受ける。0.05 は幅 90m の編隊を手前の海から見た広がり
  vec2 lobe = 2.0 * (rough + vec2(0.05, 0.012));
  z = vec2(dot(z, vec2(-ahead.y, ahead.x)), dot(z, ahead));
  z *= z;
  // 編隊に照らされた水の色。編隊のほうへ傾いた波の面を明るくして、上から見ても海面だと分かるようにする（見た目）
  float lit = 0.014 * 3600.0 / near2 * max(1.0 + 10.0 * dot(slope, toShow.xz) / sqrt(near2), 0.0);
  sea += uGlow * (fresnel * mix(0.25, 0.06, uMirror) * exp(-z.x / lobe.x - z.y / lobe.y) + lit);

  return mix(haze, sea, air);
}

void main() {
  vec3 d = normalize(vRay);
#ifdef SKY
  vec3 c = skyAt(d) * cloudsAt(d);
#else
  vec3 c = seaAt(d);
#endif
  // もやに散った機体群の光。編隊の中心と視線の離れが小さいほど明るい
  vec3 to = SHOW - cameraPosition;
  float t = max(dot(to, d), 0.0);
  float apart2 = dot(to, to) - t * t;
  c += uGlow * 0.011 / (1.0 + max(apart2, 0.0) / 4200.0) * step(0.001, t);
  gl_FragColor = vec4(toScreen(c) + dither(), 1.0);
}
`;

export function createBackdrop(o: {
  waves: THREE.Texture;
  /** 方位ごとの陸：手前の岸（km）・奥の端（km）・街の灯の割合 */
  shore: THREE.Texture;
  town: THREE.Texture;
  reflections: Pick<Reflections, 'texture' | 'frame'>;
  shared: SharedUniforms;
}) {
  const geometry = new THREE.BufferGeometry();
  // x は水平線に沿う向き、y は 0 が水平線・1 が画面の外
  const corners = new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]);
  geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.boundingSphere = new THREE.Sphere();
  const uniforms = {
    ...o.shared,
    tWaves: { value: o.waves },
    tShore: { value: o.shore },
    tTown: { value: o.town },
    tMirror: { value: o.reflections.texture },
    uFrame: { value: o.reflections.frame },
    uMirror: { value: 1 },
    uTownLight: { value: 1 },
    uGlow: { value: new THREE.Vector3() },
  };
  const part = (defines: Record<string, string>) => {
    const material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      uniforms,
      defines,
      extensions: { shaderTextureLOD: true },
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    return { mesh, material };
  };
  // 海を先に描く。映り込みの絵は海の直前に別の描画先へ描くので、本体を描いている途中で描画先を行き来しなくて済む
  const sea = part({});
  const sky = part({ SKY: '' });
  sea.mesh.add(sky.mesh);
  const materials = [sea.material, sky.material];
  return {
    mesh: sea.mesh,
    uniforms,
    /** 波・雲・映り込みを、計算ごと外す（true）か戻す（false） */
    setLite(on: boolean) {
      for (const m of materials) {
        if ('LITE' in m.defines === on) continue;
        if (on) m.defines.LITE = '';
        else delete m.defines.LITE;
        m.needsUpdate = true;
      }
    },
    dispose() {
      geometry.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
