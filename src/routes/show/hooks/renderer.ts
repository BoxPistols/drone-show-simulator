import * as THREE from 'three';
import { diagnoseWebglFailure, type WebglFailure } from '../browser';

/**
 * 舞台の WebGLRenderer を作る。作れなければ理由の見立てを返す。
 *
 * WebGL の有無は、実際に作ってみて判定する。別の canvas で探りの context を作ると解放されず、
 * ページ内の上限（ブラウザにより 8〜16）を画面の移動のたびに 1 つ使ってしまうため
 */
export function createRenderer(): THREE.WebGLRenderer | WebglFailure {
  // canvas は自前で作って渡す。context を作る前に webglcontextcreationerror を聞いておけば、
  // ブラウザが返す「なぜ作れなかったか」を案内に使える
  const canvas = document.createElement('canvas');
  let reason = '';
  const onError = (e: Event) => {
    reason = (e as WebGLContextEvent).statusMessage ?? '';
  };
  canvas.addEventListener('webglcontextcreationerror', onError);
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas,
      // 光の点とグラデーションには効かず、携帯の GPU では高くつく
      antialias: false,
      preserveDrawingBuffer: false,
      // 空と海で全面を塗るので、後ろを透かす必要が無い
      alpha: false,
      stencil: false,
      powerPreference: 'default',
    });
    // 材料は自分で sRGB を書く（scene/glsl.ts）ので、three の色変換は使わない。小窓の描画先と同じ設定にそろえ、
    // 本体と小窓で同じシェーダーを使い回す（既定のままだと、小窓を開いたときに全部をもう一度作る）
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    // three 0.160 は WebGL 2 を使えないと WebGL 1 で作るが、舞台のシェーダーは WebGL 2 でしか動かない
    if (!renderer.capabilities.isWebGL2) {
      renderer.dispose();
      renderer.forceContextLoss();
      console.warn('useDroneShow: WebGL 2 is not available; chrome-only mode');
      return { kind: 'webgl2-missing', detail: '' };
    }
    return renderer;
  } catch (err) {
    const failure = diagnoseWebglFailure(typeof WebGLRenderingContext !== 'undefined', reason);
    console.warn('useDroneShow: WebGL renderer init failed; chrome-only mode', failure, err);
    return failure;
  } finally {
    canvas.removeEventListener('webglcontextcreationerror', onError);
  }
}

/** 準備ができたかを返す関数。three 0.160 の WebGLProgram にあるが、型には無い */
interface Compiling {
  isReady?: () => boolean;
}

/**
 * renderer.compile() で準備を始めたシェーダーが、全部できたか。できる前に描くと、できるまで画面全体が止まる。
 * 聞くだけなら止まらない（KHR_parallel_shader_compile）。この拡張の無い端末では、いつも true になる
 */
export function shadersReady(renderer: THREE.WebGLRenderer): boolean {
  const programs = (renderer.info.programs ?? []) as readonly Compiling[];
  return programs.every((program) => program.isReady?.() ?? true);
}
