import * as THREE from 'three';
import { makeCity } from './city';
import { coastline } from './layout';
import { type Extent, extentOf, frameLines, gridLines, wireLines } from './wireLines';
import { createGlitch, GLITCH_FRAGMENT, GLITCH_VERTEX, type Glitch, WIRE } from './wireLook';

/**
 * 線の表示：同じ舞台を、白黒の線と点だけで描く。夜景とは別の場面で、使うときに初めて作る。
 *
 * 夜景と違って奥行きの比較（深度）を使い、面で奥の線を隠す。本体の canvas と小窓の描画先には線をなめらかにする
 * 機能と深度が無いので、どちらも自分の描画先に描いてから写す。
 */
export interface WireScene {
  readonly glitch: Glitch;
  /** 群れが動いたとき。範囲の枠と、高さの文字を合わせる */
  sync: (positions: Float32Array) => void;
  /** いまの描画先へ 1 枚描く。smooth は線をなめらかにするか */
  draw: (
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    inset: boolean,
    smooth: boolean
  ) => void;
  dispose: () => void;
}

/** 線の表示で見える近さと遠さ（m）。奥の山まで入る */
const NEAR = 1;
const FAR = 12_000;
/** 遠い線が地の色に溶け始める所と、消える所（m。見た目） */
const HAZE = [500, 5200] as const;
/** 海面の升目を、いちばん濃く描くカメラの高さ（m。見た目） */
const GRID_FULL = 40;
/** 機体の点の直径（m）と、画面での下限と上限（px）。実物より大きく描く（見た目） */
const DOT_M = 1.5;
const DOT_MIN = 1.8;
const DOT_MAX = 26;

const DOT_VERTEX = /* glsl */ `
attribute vec3 color;
uniform float uScale;
varying float vLit;
void main() {
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * at;
  gl_PointSize = clamp(${DOT_M.toFixed(1)} * uScale / max(-at.z, 0.1), ${DOT_MIN.toFixed(1)}, ${DOT_MAX.toFixed(1)});
  // 灯を消している機体と、乗っている機体は描かない
  vLit = max(color.r, max(color.g, color.b));
}
`;
const DOT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
varying float vLit;
void main() {
  if (vLit < 0.02 || length(gl_PointCoord - 0.5) > 0.5) discard;
  gl_FragColor = vec4(uColor, 1.0);
}
`;

/** 舞台の材料は画面の値をそのまま書くので、色も変換せずに持つ */
const raw = (hex: number) => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);

const shapeOf = (data: ArrayLike<number>) => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(data), 3));
  return geometry;
};

/** 「高さ 62〜136 m」の札。画面での大きさは、離れても変わらない */
function createHeightTag() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  // テスト環境の canvas には 2D の描画が無い
  const pen = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  const material = new THREE.SpriteMaterial({
    map: texture,
    depthTest: false,
    fog: false,
    sizeAttenuation: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.center.set(0.5, -0.2);
  let shown = '';
  return {
    sprite,
    set({ low, high }: Extent) {
      sprite.position.set((low[0] + high[0]) / 2, high[1], high[2]);
      const text = `海面から ${String(Math.round(low[1]))}〜${String(Math.round(high[1]))} m`;
      if (text === shown || !pen) return;
      shown = text;
      pen.clearRect(0, 0, canvas.width, canvas.height);
      pen.font = '500 40px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif';
      pen.textAlign = 'center';
      pen.textBaseline = 'middle';
      pen.fillStyle = `#${WIRE.line.toString(16)}`;
      pen.fillText(text, canvas.width / 2, 34);
      texture.needsUpdate = true;
    },
    /** 文字の高さが 14px ほどになる倍率。sizeAttenuation を切った札の大きさは、画角と画面の高さで決まる */
    fit(camera: THREE.PerspectiveCamera, cssHeight: number) {
      const h = (22 / cssHeight) * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      sprite.scale.set((h * canvas.width) / canvas.height, h, 1);
    },
    dispose() {
      texture.dispose();
      material.dispose();
    },
  };
}

export function createWireScene(o: {
  /** 灯と同じバッファ */
  positions: THREE.BufferAttribute;
  colors: THREE.BufferAttribute;
  reducedMotion: boolean;
}): WireScene {
  const scene = new THREE.Scene();
  scene.background = raw(WIRE.back);
  scene.fog = new THREE.Fog(0, HAZE[0], HAZE[1]);
  scene.fog.color.copy(raw(WIRE.back));

  const shape = wireLines(makeCity(), coastline());
  const line = (data: ArrayLike<number>, hex: number) => {
    const material = new THREE.LineBasicMaterial({ color: raw(hex) });
    const made = new THREE.LineSegments(shapeOf(data), material);
    made.frustumCulled = false;
    scene.add(made);
    return made;
  };
  const faces = new THREE.Mesh(
    shapeOf(shape.faces),
    new THREE.MeshBasicMaterial({
      color: raw(WIRE.face),
      side: THREE.DoubleSide,
      // 面を少し奥へ下げ、同じ所にある線を隠さないようにする
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 4,
    })
  );
  faces.frustumCulled = false;
  scene.add(faces);
  const [gridFrom, gridTo] = [raw(WIRE.back), raw(WIRE.grid)];
  const grid = line(gridLines(), WIRE.grid);
  const weak = line(shape.weak, WIRE.edge);
  const strong = line(shape.strong, WIRE.line);
  const frame = line(frameLines(extentOf([0, 0, 0])), WIRE.edge);
  const frameAt = frame.geometry.getAttribute('position') as THREE.BufferAttribute;
  frameAt.setUsage(THREE.DynamicDrawUsage);

  const dots = new THREE.Points(
    new THREE.BufferGeometry()
      .setAttribute('position', o.positions)
      .setAttribute('color', o.colors),
    new THREE.ShaderMaterial({
      vertexShader: DOT_VERTEX,
      fragmentShader: DOT_FRAGMENT,
      uniforms: { uScale: { value: 1000 }, uColor: { value: raw(WIRE.line) } },
    })
  );
  dots.frustumCulled = false;
  const tag = createHeightTag();
  scene.add(dots, tag.sprite);

  // ---- 描画先から写す面 ----
  const copy = new THREE.ShaderMaterial({
    vertexShader: GLITCH_VERTEX,
    fragmentShader: GLITCH_FRAGMENT,
    uniforms: { tFrame: { value: null }, uGlitch: { value: 0 } },
    depthTest: false,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), copy);
  plane.frustumCulled = false;
  const flat = new THREE.Scene().add(plane);
  const eye = new THREE.PerspectiveCamera();
  const glitch = createGlitch(!o.reducedMotion);
  const size = new THREE.Vector2();
  /** 本体用と小窓用。大きさが違うので分けておく */
  const frames: Partial<Record<'main' | 'inset', THREE.WebGLRenderTarget>> = {};
  const frameFor = (key: 'main' | 'inset', w: number, h: number, samples: number) => {
    let made = frames[key];
    if (made && made.samples !== samples) {
      made.dispose();
      made = undefined;
    }
    made ??= new THREE.WebGLRenderTarget(w, h, { samples });
    if (made.width !== w || made.height !== h) made.setSize(w, h);
    frames[key] = made;
    return made;
  };

  return {
    glitch,
    sync(positions) {
      const extent = extentOf(positions);
      frameAt.copyArray(frameLines(extent));
      frameAt.needsUpdate = true;
      tag.set(extent);
    },
    draw(renderer, camera, inset, smooth) {
      const goal = renderer.getRenderTarget();
      if (goal) size.set(goal.width, goal.height);
      else renderer.getDrawingBufferSize(size);
      eye.copy(camera, false);
      eye.near = NEAR;
      eye.far = FAR;
      eye.updateProjectionMatrix();
      dots.material.uniforms.uScale!.value = size.y * eye.projectionMatrix.elements[5]! * 0.5;
      // 低い所から見ると升目の線が重なり、水平線に明るい帯ができるので、薄くする
      const above = THREE.MathUtils.clamp(eye.position.y / GRID_FULL, 0.25, 1);
      grid.material.color.lerpColors(gridFrom, gridTo, above);
      tag.sprite.visible = !inset;
      tag.fit(eye, size.y / renderer.getPixelRatio());
      const target = frameFor(inset ? 'inset' : 'main', size.x, size.y, smooth ? 4 : 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, eye);
      renderer.setRenderTarget(goal);
      copy.uniforms.tFrame!.value = target.texture;
      copy.uniforms.uGlitch!.value = inset ? 0 : glitch.value;
      renderer.render(flat, eye);
    },
    dispose() {
      for (const one of [grid, weak, strong, frame, faces, plane]) one.geometry.dispose();
      for (const one of [grid, weak, strong, frame]) one.material.dispose();
      for (const one of [faces.material, dots.material, dots.geometry, copy]) one.dispose();
      for (const one of Object.values(frames)) one.dispose();
      tag.dispose();
      scene.clear();
    },
  };
}
