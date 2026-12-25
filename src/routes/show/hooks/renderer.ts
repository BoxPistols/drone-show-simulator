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
    return new THREE.WebGLRenderer({
      canvas,
      // 光の点とグラデーションには効かず、携帯の GPU では高くつく
      antialias: false,
      preserveDrawingBuffer: false,
      // 空と海で全面を塗るので、後ろを透かす必要が無い
      alpha: false,
      stencil: false,
      powerPreference: 'default',
    });
  } catch (err) {
    const failure = diagnoseWebglFailure(typeof WebGLRenderingContext !== 'undefined', reason);
    console.warn('useDroneShow: WebGL renderer init failed; chrome-only mode', failure, err);
    return failure;
  } finally {
    canvas.removeEventListener('webglcontextcreationerror', onError);
  }
}
