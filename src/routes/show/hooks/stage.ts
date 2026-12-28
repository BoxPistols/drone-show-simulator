import * as THREE from 'three';
import { DRONE_COUNT } from '~/lib/formations';
import type { SkyKey } from '~/types/formations';
import { createEnvironment, type SceneQuality } from '../scene/environment';
import { createWireScene, type WireScene } from '../scene/wire';
import { createDroneBodies } from './droneBodies';
import { createDroneLights, pointScale } from './droneLights';
import { createTrails } from './trails';

/** 灯・残像の見た目の設定 */
export interface StageLook {
  /** 灯の大きさの倍率（設定の「機体の大きさ」） */
  size: number;
  glow: boolean;
  trails: boolean;
}

/** 舞台に出す群れの姿（flock.ts が作る） */
interface FlockPose {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
}

export interface Stage {
  setSky: (key: SkyKey) => void;
  setQuality: (q: SceneQuality) => void;
  setLook: (look: StageLook) => void;
  /** 夜景の代わりに、線で描くか */
  setWire: (on: boolean) => void;
  /** 視点が切り替わった。線の表示では、画面を短く乱して知らせる */
  cut: () => void;
  /** 画面の乱れを dt 秒進める。描き直しが要れば true */
  step: (dt: number) => boolean;
  /** 群れの姿を写し取る。moved は前回から群れを進めた時間（秒）で、残像の記録に使う */
  sync: (pose: FlockPose, moved: number) => void;
  /** 乗っている機体（-1 なら無し）。カメラの位置にある灯は、本体の絵では消す */
  setHost: (index: number) => void;
  /** 編隊の中心（m） */
  readonly center: Readonly<THREE.Vector3>;
  /** 全部の材料のシェーダーの準備を始める。終わったかは renderer.ts の shadersReady() で分かる */
  compile: (renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) => void;
  /**
   * いまの描画先へ 1 枚描く。heightPx は描画先の高さ、elapsed は海や星を動かす秒。
   * inset は小窓を描くとき true（重い層と機体の形を省き、乗っている機体の灯も描く）
   */
  draw: (
    renderer: THREE.WebGLRenderer,
    camera: THREE.PerspectiveCamera,
    heightPx: number,
    elapsed: number,
    inset: boolean
  ) => void;
  dispose: () => void;
}

/** 3D の舞台。空・海・街（scene/）、機体の灯、残像、近い機体の形をまとめ、1 枚描くところまでを受け持つ */
export function createStage(reducedMotion: boolean): Stage {
  const scene = new THREE.Scene();
  const positions = new THREE.BufferAttribute(new Float32Array(DRONE_COUNT * 3), 3);
  const colors = new THREE.BufferAttribute(new Float32Array(DRONE_COUNT * 3), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  colors.setUsage(THREE.DynamicDrawUsage);

  const environment = createEnvironment({ positions, colors, count: DRONE_COUNT, reducedMotion });
  const lights = createDroneLights(positions, colors);
  const trails = createTrails();
  const bodies = createDroneBodies();
  trails.points.renderOrder = 15;
  scene.add(environment.group, bodies.group, trails.points, lights.points);

  let source: FlockPose = {
    positions: positions.array as Float32Array,
    colors: new Float32Array(DRONE_COUNT * 3),
  };
  let host = -1;
  let hostLit = true;
  let quality: SceneQuality = 'high';
  let look: StageLook = { size: 1, glow: true, trails: false };
  /** 線の表示。初めて使うときに作る */
  let wire: WireScene | null = null;
  let wired = false;
  const center = new THREE.Vector3(0, 60, 0);
  /** 灯の平均の色（線形の RGB）。海面ともやの照り返しに使う */
  const tint = new THREE.Vector3();

  /** 乗っている機体の灯をつける・消す */
  function lightHost(on: boolean) {
    if (host < 0 || on === hostLit) return;
    for (let c = 0; c < 3; c++) {
      colors.array[host * 3 + c] = on ? source.colors[host * 3 + c]! : 0;
    }
    // 部分更新（addUpdateRange）は全体の更新と取り合うので使わない。660 機ぶん 8KB の転送で済む
    colors.needsUpdate = true;
    hostLit = on;
  }

  function applyLook() {
    lights.setLook(look.size, look.glow ? 1 : 0);
    trails.setSize(look.size);
    const streaks = look.trails && quality !== 'lite';
    // 見えない間は記録していないので、見え始めるときは今の位置から始める
    if (streaks && !trails.points.visible) trails.restart(source.positions);
    trails.points.visible = streaks;
    environment.setGlow(tint.x, tint.y, tint.z, look.size);
  }

  return {
    center,
    compile(renderer, camera) {
      renderer.compile(scene, camera);
      environment.compile(renderer, camera);
    },
    setSky(key) {
      environment.setSky(key);
      bodies.setSky(key);
    },
    setQuality(q) {
      quality = q;
      environment.setQuality(q);
      applyLook();
    },
    setLook(next) {
      look = next;
      applyLook();
    },
    setWire(on) {
      wired = on;
      if (!on) return;
      wire ??= createWireScene({ positions, colors, reducedMotion });
      wire.sync(source.positions);
      wire.glitch.hit();
    },
    cut() {
      if (wired) wire?.glitch.hit();
    },
    step: (dt) => wired && wire !== null && wire.glitch.step(dt),
    sync(pose, moved) {
      source = pose;
      const p = pose.positions;
      const c = pose.colors;
      positions.copyArray(p);
      positions.needsUpdate = true;
      colors.copyArray(c);
      colors.needsUpdate = true;
      hostLit = true;
      const sum = [0, 0, 0, 0, 0, 0];
      for (let o = 0; o < p.length; o += 3) {
        for (let k = 0; k < 3; k++) {
          sum[k] = sum[k]! + p[o + k]!;
          sum[k + 3] = sum[k + 3]! + c[o + k]!;
        }
      }
      center.set(sum[0]!, sum[1]!, sum[2]!).divideScalar(DRONE_COUNT);
      tint.set(sum[3]!, sum[4]!, sum[5]!).divideScalar(DRONE_COUNT);
      environment.setGlow(tint.x, tint.y, tint.z, look.size);
      if (wired) wire?.sync(p);
      if (trails.points.visible) trails.record(p, c, moved, host);
    },
    setHost(index) {
      if (index === host) return;
      lightHost(true);
      host = index;
    },
    draw(renderer, camera, heightPx, elapsed, inset) {
      lightHost(inset);
      if (wired && wire) {
        wire.draw(renderer, camera, inset, quality !== 'lite');
        return;
      }
      const scale = pointScale(heightPx, camera);
      lights.setScale(scale);
      trails.setScale(scale);
      environment.setPoints({ pixelScale: scale.pixelScale, maxSize: scale.maxSize });
      environment.setInset(inset);
      environment.update(elapsed, camera);
      bodies.group.visible = !inset && host >= 0 && quality !== 'lite';
      if (bodies.group.visible) {
        bodies.update(source.positions, source.colors, camera.position, host);
      }
      renderer.render(scene, camera);
    },
    dispose() {
      environment.dispose();
      lights.dispose();
      trails.dispose();
      bodies.dispose();
      wire?.dispose();
      scene.clear();
    },
  };
}
