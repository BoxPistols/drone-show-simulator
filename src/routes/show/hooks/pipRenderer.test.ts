import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { createPipRenderer } from './pipRenderer';

const { targets } = FORMATIONS[0]!;
const center = new THREE.Vector3(0, 60, 0);
const views = [10, 200, 300].map((index, k) => ({
  index,
  rect: { x: 1180, y: 68 + k * 145, w: 240, h: 135 },
}));

function setup() {
  const renderer = {
    setRenderTarget: vi.fn(),
    setScissorTest: vi.fn(),
    setViewport: vi.fn(),
    setScissor: vi.fn(),
    render: vi.fn(),
  };
  const pips = createPipRenderer(renderer as unknown as THREE.WebGLRenderer);
  const drawn: { y: number; height: number }[] = [];
  /** 最後に描いた小窓の向き */
  const facing = new THREE.Vector3();
  const update = (interval: number, all = false, dt = 1 / 60, positions = targets) => {
    drawn.length = 0;
    pips.update({
      positions,
      center,
      interval,
      all,
      dt,
      draw: (camera, height) => {
        drawn.push({ y: camera.position.y, height });
        facing.copy(camera.getWorldDirection(facing));
      },
    });
    return drawn.length;
  };
  return { renderer, pips, update, drawn, facing };
}

describe('小窓の描画', () => {
  it('負荷で許された数だけ用意し、変わったときだけ true を返す', () => {
    const { pips } = setup();
    expect(pips.sync(views, 3, 1)).toBe(true);
    expect(pips.sync(views, 3, 1)).toBe(false);
    expect(pips.indices).toEqual([10, 200, 300]);
    expect(pips.sync(views, 2, 1)).toBe(true);
    expect(pips.indices).toEqual([10, 200]);
    expect(pips.sync(views, 2, 1.5)).toBe(true); // 解像度が変わった
    expect(pips.sync([], 0, 1.5)).toBe(true);
    expect(pips.indices).toEqual([]);
  });

  it('機体の位置から描き、描画先の高さを渡す（光の点の大きさがここから決まる）', () => {
    const { pips, update, drawn } = setup();
    pips.sync(views, 3, 1.5);
    expect(update(1)).toBe(3);
    expect(drawn[0]!.y).toBeCloseTo(targets[10 * 3 + 1]!, 4);
    expect(drawn[0]!.height).toBe(Math.round(135 * 1.5));
  });

  it('間引くときは 1 枚ずつ交代で描き、追加した直後と画像保存のときは全部描く', () => {
    const { pips, update } = setup();
    pips.sync(views, 3, 1);
    expect(update(3)).toBe(3); // 追加した直後
    expect([update(3), update(3), update(3)]).toEqual([1, 1, 1]);
    expect(update(3, true)).toBe(3);
  });

  it('編隊の中心のそばを通っても、向きは一瞬で裏返らない。止まっているときは、すぐ目標へ向く', () => {
    const { pips, update, facing } = setup();
    pips.sync([{ ...views[0]!, index: 0 }], 1, 1);
    /** 中心から x（m）だけ横にいる機体の向きの x 成分 */
    const at = (x: number, dt: number) => {
      update(1, false, dt, new Float32Array([x, 60, 0.5]));
      return facing.x;
    };
    expect(at(-3, 1 / 60)).toBeGreaterThan(0.9); // 開いた直後は、すぐ中心へ向く
    const from = facing.clone();
    at(3, 1 / 60);
    expect(from.angleTo(facing)).toBeCloseTo((2 * Math.PI) / 3 / 60, 3);
    for (let i = 0; i < 120; i++) at(3, 1 / 60);
    expect(facing.x).toBeLessThan(-0.9);
    at(0, 1 / 60); // 真ん中（1m 以内）では前の向きのまま
    expect(facing.x).toBeLessThan(-0.9);
    expect(at(-3, Infinity)).toBeGreaterThan(0.9);
  });

  it('描き終えたら、描画先を画面に戻す', () => {
    const { pips, update, renderer } = setup();
    pips.sync(views, 1, 1);
    update(1);
    expect(renderer.setRenderTarget).toHaveBeenLastCalledWith(null);
  });

  it('左上から数えた位置を、左下から数える WebGL の座標に直して貼る', () => {
    const { pips, update, renderer } = setup();
    pips.sync(views, 1, 1);
    update(1);
    pips.paste(900);
    expect(renderer.setViewport).toHaveBeenLastCalledWith(1180, 900 - 68 - 135, 240, 135);
    expect(renderer.setScissorTest).toHaveBeenLastCalledWith(false);
  });
});
