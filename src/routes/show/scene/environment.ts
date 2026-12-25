import * as THREE from 'three';
import type { SkyKey } from '~/types/formations';
import { createBackdrop } from './backdrop';
import { makeCity } from './city';
import { bakeFacades, FACADE_H, FACADE_W, panelAverages } from './facade';
import { averageLight, bakeGroundLights, GROUND_SIZE } from './groundLights';
import { ROUTES } from './harbor';
import { polar } from './layout';
import { createReflections, type SharedUniforms } from './reflections';
import { skylineBands } from './roofline';
import { bakeSky, deepWater, SKY_H, SKY_W, skyColor } from './sky';
import { createSkyline, createStarLayer, STREETS_FROM } from './skyline';
import { makeStars, STAR_COUNT } from './stars';
import { bakeWaves, WAVE_SIZE } from './waves';

/**
 * ドローンショーの舞台：夜の湾の空・海・星・対岸の街・つり橋・船と、海面の映り込み。
 *
 * 1 単位 = 1m、海面が y = 0、編隊の中心が原点の真上。街は -z の側、観客席は +z の側、+z の奥は暗い沖。
 * 全部の層が深度を使わず、決めた順（renderOrder）に上から塗る。機体（renderOrder 0 以上）は必ずその上に載る。
 * 時間で動く物はすべて update() の秒だけから決まり、同じ秒なら同じ絵になる（一時停止中に描き直さなくてよい）
 */

export type SceneQuality = 'high' | 'mid' | 'lite';

export interface SceneEnvironment {
  /** scene.add する。空・海・星・街・映り込みを含む */
  readonly group: THREE.Group;
  setSky(key: SkyKey): void;
  /** high = 全部 / mid = 波と映り込みを減らす / lite = 単純な空と海、映り込みなし */
  setQuality(q: SceneQuality): void;
  /**
   * 光点の大きさの換算（px = 大きさ m × pixelScale ÷ 距離 m）と、点の大きさの上限 px。
   * 小窓を描く間は値を変えて呼び、終わったら戻す
   */
  setPoints(p: { pixelScale: number; maxSize: number }): void;
  /** 小窓を描く間だけ true。重い層を省く */
  setInset(on: boolean): void;
  /** 機体群の光の平均色と強さ（海面ともやの照り返しに使う） */
  setGlow(r: number, g: number, b: number, strength: number): void;
  /** elapsed は再生中だけ進む秒。一時停止中は同じ値で呼ばれる */
  update(elapsed: number, camera: THREE.PerspectiveCamera): void;
  /** 映り込みの下描きに使うシェーダーの準備を始める（group の中の材料は、舞台ごと準備する） */
  compile(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void;
  dispose(): void;
}

/** 品質ごとの設定。waves = 重ねる波の数、mirror = 映り込みの絵の縦の画素数（0 は描かない）、stars = 星の数 */
const LEVELS: Readonly<Record<SceneQuality, { waves: number; mirror: number; stars: number }>> = {
  high: { waves: 3, mirror: 80, stars: STAR_COUNT },
  mid: { waves: 2, mirror: 48, stars: STAR_COUNT },
  lite: { waves: 0, mirror: 0, stars: STAR_COUNT / 2 },
};

/** 映り込みの絵の、縦の 1 画素に対する横の細かさ。縦に伸びた光なので、縦は粗くてよい */
const MIRROR_FINE = 8;

/** 空ごとの、窓明かり・街の灯の筋・陸の灯の強さ（見た目）。薄明では点いている窓がまだ少ない */
const TOWN_LIGHT: Readonly<Record<SkyKey, { windows: number; shine: number; ground: number }>> = {
  night: { windows: 0.95, shine: 0.8, ground: 0.5 },
  twilight: { windows: 0.7, shine: 0.65, ground: 0.35 },
  dawn: { windows: 0.45, shine: 0.5, ground: 0.25 },
};

function image(data: Uint8Array<ArrayBuffer>, width: number, height: number, wrap: THREE.Wrapping) {
  const texture = new THREE.DataTexture(
    data,
    width,
    height,
    THREE.RGBAFormat,
    THREE.UnsignedByteType
  );
  texture.wrapS = wrap;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** 明るさをそのまま持つ表。半精度の浮動小数点は、どの端末の WebGL2 でもなめらかな補間が使える */
function table(data: Float32Array, width: number, height: number) {
  const half = Uint16Array.from(data, (v) => THREE.DataUtils.toHalfFloat(v));
  const texture = new THREE.DataTexture(half, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  // 横は方位なので 1 周でつながる
  texture.wrapS = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** コンクリートやタイルの壁が返す光の、赤・緑・青の偏り（見た目） */
const WALL_TINT = [1.08, 1, 0.8] as const;

/** 観客席の側（方位 180 度）を向いた壁が返す、空の光。壁の正面の空ほど強く効く */
function wallLight(key: SkyKey): THREE.Vector3 {
  const sum = new THREE.Vector3();
  let total = 0;
  for (let high = 5; high < 90; high += 10) {
    for (let turn = -75; turn <= 75; turn += 30) {
      const [up, side] = [high, turn].map((v) => Math.cos(THREE.MathUtils.degToRad(v))) as [
        number,
        number,
      ];
      const share = up * up * side; // 壁の向きとの余弦 × その高さの空の帯の細さ
      sum.addScaledVector(new THREE.Vector3(...skyColor(key, 180 + turn, high)), share);
      total += share;
    }
  }
  return sum.multiplyScalar(1 / total).multiply(new THREE.Vector3(...WALL_TINT));
}

export function createEnvironment(o: {
  /** 機体の点と同じバッファ。変わった回だけ、映り込みが読み取る */
  positions: THREE.BufferAttribute;
  colors: THREE.BufferAttribute;
  count: number;
  reducedMotion: boolean;
}): SceneEnvironment {
  const city = makeCity();
  const facadeImage = bakeFacades();
  const waves = image(bakeWaves(), WAVE_SIZE, WAVE_SIZE, THREE.RepeatWrapping);
  const facade = image(facadeImage, FACADE_W, FACADE_H, THREE.ClampToEdgeWrapping);
  const groundLights = bakeGroundLights();
  const town = image(groundLights, GROUND_SIZE, GROUND_SIZE, THREE.RepeatWrapping);
  // 浅い角度で見下ろす面なので、横のにじみを抑える
  town.anisotropy = 4;
  // 波は細かくなる所で消していく（optics.ts の waveKeep）ので、ぼかしの段の間はつながなくてよい。海の画素ごとに 3 回
  // 読むので、読む量を半分にする
  waves.minFilter = THREE.LinearMipmapNearestFilter;
  // 空の表は、一度見た空の分を作り直さずに使い回す
  const skies = new Map<SkyKey, THREE.DataTexture>();
  const skyOf = (key: SkyKey) => {
    const made = skies.get(key) ?? table(bakeSky(key), SKY_W, SKY_H);
    skies.set(key, made);
    return made;
  };

  // 層をまたいで同じ値を使う uniform。1 か所を変えれば全部の層に効く
  const shared: SharedUniforms = {
    tSky: { value: skyOf('night') },
    uTime: { value: 0 },
    uRoutes: {
      value: ROUTES.map((r) => {
        const forward = polar(r.heading, 1);
        return new THREE.Vector4(forward.x, forward.z, r.speed, r.length);
      }),
    },
    uPixel: { value: 0.001 },
    uWaves: { value: 3 },
    uBlink: { value: o.reducedMotion ? 0 : 1 },
  };
  const bands = skylineBands(city, panelAverages(facadeImage));
  const reflections = createReflections({ ...o, city, bands, shared });
  const backdrop = createBackdrop({ waves, reflections, shared });
  const townAverage = averageLight(groundLights);
  const skyline = createSkyline({ city, facade, town, townAverage, waves, shared });
  const stars = createStarLayer({ field: makeStars(), shared, twinkle: !o.reducedMotion });

  const group = new THREE.Group();
  group.name = 'environment';
  // 海をいちばん先に描く。映り込みの絵はその直前に別の描画先へ描くので、本体を描いている途中で描画先を行き来しなくて済む
  const { sea, smooth } = backdrop;
  const { streets, mesh, lamps } = skyline;
  const layers = [sea, smooth, stars.points, streets, mesh, lamps];
  layers.forEach((layer, i) => {
    layer.renderOrder = i - 100;
    group.add(layer);
  });

  let level = LEVELS.high;
  let inset = false;
  const size = new THREE.Vector2();
  sea.onBeforeRender = (renderer, _scene, camera) => {
    let on = false;
    if (!inset) {
      renderer.getDrawingBufferSize(size);
      // 縦長でも横長でも、1 画素が見込む角度を同じにする。画面より細かくはしない
      const columns = (level.mirror * MIRROR_FINE * size.x) / Math.max(size.y, 1);
      reflections.resize(Math.round(Math.max(64, Math.min(columns, size.x))), level.mirror);
      on = reflections.render(renderer, camera as THREE.PerspectiveCamera);
    }
    backdrop.uniforms.uMirror.value = on ? 1 : 0;
  };

  let above = false;
  /** 陸に敷いた灯の並びは、上から見るときだけ描く。小窓は小さいので省く */
  const applyStreets = () => skyline.setStreets(above && !inset && level.waves > 0);
  const applyLevel = () => {
    shared.uWaves.value = level.waves;
    backdrop.setLite(level.waves === 0);
    stars.points.geometry.setDrawRange(0, level.stars);
    applyStreets();
  };
  applyLevel();

  const setSky = (key: SkyKey) => {
    shared.tSky.value = skyOf(key);
    const light = TOWN_LIGHT[key];
    reflections.uniforms.uShine.value = light.shine;
    skyline.setLights(light.windows, light.ground);
    skyline.ambient.copy(wallLight(key));
    backdrop.uniforms.uDeep.value.set(...deepWater(key));
  };
  setSky('night');

  return {
    group,
    setSky,
    compile: (renderer, camera) => reflections.compile(renderer, camera),
    setQuality(q) {
      level = LEVELS[q];
      applyLevel();
    },
    setPoints({ pixelScale, maxSize }) {
      shared.uPixel.value = 1 / Math.max(pixelScale, 1);
      skyline.lampUniforms.uMaxSize.value = maxSize;
    },
    setInset(on) {
      inset = on;
      applyStreets();
    },
    setGlow(r, g, b, strength) {
      backdrop.uniforms.uGlow.value.set(r * strength, g * strength, b * strength);
    },
    update(elapsed, camera) {
      shared.uTime.value = o.reducedMotion ? 0 : elapsed;
      above = camera.position.y > STREETS_FROM;
      applyStreets();
    },
    dispose() {
      reflections.dispose();
      backdrop.dispose();
      skyline.dispose();
      stars.dispose();
      for (const t of [waves, facade, town, ...skies.values()]) t.dispose();
    },
  };
}
