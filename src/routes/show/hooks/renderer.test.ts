import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Three from 'three';
import { createRenderer } from './renderer';

const made = vi.hoisted(() => ({
  isWebGL2: true,
  fails: false,
  dispose: vi.fn(),
  forceContextLoss: vi.fn(),
}));
vi.mock('three', async (original) => {
  class WebGLRenderer {
    capabilities = { isWebGL2: made.isWebGL2 };
    dispose = made.dispose;
    forceContextLoss = made.forceContextLoss;
    constructor() {
      if (made.fails) throw new Error('Error creating WebGL context.');
    }
  }
  return { ...(await original<typeof Three>()), WebGLRenderer };
});

afterEach(() => {
  vi.restoreAllMocks();
  made.isWebGL2 = true;
  made.fails = false;
});

describe('createRenderer', () => {
  it('WebGL 2 が使えれば renderer を返す', () => {
    expect(createRenderer()).toHaveProperty('capabilities');
    expect(made.forceContextLoss).not.toHaveBeenCalled();
  });

  it('WebGL 1 しか使えないときは、context を手放して理由を返す（舞台のシェーダーが動かない）', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    made.isWebGL2 = false;
    expect(createRenderer()).toEqual({ kind: 'webgl2-missing', detail: '' });
    expect(made.forceContextLoss).toHaveBeenCalledTimes(1);
  });

  it('作れなければ、理由の見立てを返す', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    made.fails = true;
    expect(createRenderer()).toHaveProperty('kind');
  });
});
