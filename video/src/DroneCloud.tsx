import { useLayoutEffect, useMemo, useRef } from 'react';
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { linearToSrgb } from '~/lib/colorRamp';
import { DRONE_COUNT, FORMATIONS, formationColors } from '~/lib/formations';
import { prng } from '~/lib/prng';

/** 演目の切り替え。frame から始まり、morph フレームかけて前の形と色から移る */
export type CloudStep = { id: string; frame: number; morph: number };

type Props = {
  steps: readonly CloudStep[];
  /** 画面上の中心（px） */
  cx: number;
  cy: number;
  /** 1m あたりの px */
  scale: number;
  opacity?: number;
};

/** 編隊の中心（高さ 60m）を、アプリの観客席と同じ +z の側から見る */
const FOCUS_Y = 60;
const CAMERA_DIST = 320;
/** 見上げる角度（ラジアン）。目の高さは 60 - 320 × sin(0.13) で約 19m。平たい演目は形のほうが客席へ傾いている */
const LOOK_UP = 0.13;
/** 熊や心臓は平たいので、回し続けると真横を向く瞬間に線になる。正面を中心に左右へ振るだけにする */
const SWAY = 0.5;
const SWAY_SPEED = 0.02;

/** 離陸前、地上に格子状に並んだ配置 */
function groundGrid(n: number): Float32Array {
  const out = new Float32Array(n * 3);
  const cols = Math.ceil(Math.sqrt(n));
  const pitch = 3;
  for (let i = 0; i < n; i++) {
    out[i * 3] = ((i % cols) - cols / 2) * pitch;
    out[i * 3 + 1] = 0;
    out[i * 3 + 2] = (Math.floor(i / cols) - cols / 2) * pitch;
  }
  return out;
}

type Shape = {
  /** 位置（m）。機体数×3 */
  points: Float32Array;
  /** 色（線形の RGB、0..1）。機体数×3 */
  colors: Float32Array;
};

/** 離陸前の明るさ。低い所から見ると格子が重なって白く固まるので、線形で 1/8 に落とす */
const GROUND_LEVEL = 0.125;

/** 地上の機体は、次に作る球体の色を暗くして灯す */
function shapeOf(id: string): Shape {
  const index = FORMATIONS.findIndex((f) => f.id === (id === 'ground' ? 'sphere' : id));
  const f = FORMATIONS[index];
  if (!f) throw new Error(`unknown formation: ${id}`);
  const colors = new Float32Array(DRONE_COUNT * 3);
  formationColors(index, 'formation', colors);
  if (id !== 'ground') return { points: f.targets, colors };
  return { points: groundGrid(DRONE_COUNT), colors: colors.map((v) => v * GROUND_LEVEL) };
}

const SPRITE_SIZE = 48;
/** 色をまとめる粗さ（0〜255 のうち）。見分けられない差の色で画像を増やさない */
const COLOR_STEP = 8;
const sprites = new Map<string, HTMLCanvasElement>();

/** 線形の RGB の光の玉。明るい色ほど芯を白へ寄せる。同じ色は一度だけ作り、drawImage で重ねる */
function spriteOf(r: number, g: number, b: number): HTMLCanvasElement {
  const rgb = [r, g, b].map((v) =>
    Math.min(255, Math.round((linearToSrgb(v) * 255) / COLOR_STEP) * COLOR_STEP)
  );
  const color = rgb.join(',');
  const known = sprites.get(color);
  if (known) return known;
  const level = Math.max(...rgb);
  const core = rgb.map((v) => Math.round(v + (level - v) * (level / 255))).join(',');
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE_SIZE;
  const ctx = c.getContext('2d')!;
  const half = SPRITE_SIZE / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgb(${core})`);
  grad.addColorStop(0.18, `rgb(${color})`);
  grad.addColorStop(0.45, `rgba(${color},0.33)`);
  grad.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  sprites.set(color, c);
  return c;
}

const ease = Easing.inOut(Easing.cubic);

/**
 * 660 機の点群。アプリの src/lib/formations の座標と色をそのまま使い、2D canvas に透視投影で描く。
 * 動画の書き出しは GPU の有無に左右されないよう、WebGL は使わない。
 */
export function DroneCloud({ steps, cx, cy, scale, opacity = 1 }: Props) {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);

  const shapes = useMemo(() => steps.map((s) => shapeOf(s.id)), [steps]);
  const twinkle = useMemo(() => {
    const rnd = prng(20261103);
    return Array.from({ length: DRONE_COUNT }, () => rnd() * Math.PI * 2);
  }, []);

  // 書き出しはこの描画のあとに撮られるので、レイアウト直後に同期で描く
  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const g = canvas.getContext('2d')!;
    g.clearRect(0, 0, width, height);
    g.globalCompositeOperation = 'lighter';

    // いまの演目と、その前の演目
    let k = 0;
    for (let i = 0; i < steps.length; i++) if (frame >= steps[i]!.frame) k = i;
    const { points: cur, colors: curColor } = shapes[k]!;
    const { points: prev, colors: prevColor } = shapes[Math.max(0, k - 1)]!;
    const step = steps[k]!;
    const t = k === 0 ? 1 : ease(Math.min(1, Math.max(0, (frame - step.frame) / step.morph)));

    const angle = SWAY * Math.sin(frame * SWAY_SPEED);
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const ct = Math.cos(LOOK_UP);
    const st = Math.sin(LOOK_UP);

    for (let i = 0; i < DRONE_COUNT; i++) {
      const o = i * 3;
      const x = prev[o]! + (cur[o]! - prev[o]!) * t;
      const y = prev[o + 1]! + (cur[o + 1]! - prev[o + 1]!) * t - FOCUS_Y;
      const z = prev[o + 2]! + (cur[o + 2]! - prev[o + 2]!) * t;

      const rx = x * ca - z * sa;
      const rz = x * sa + z * ca;
      const ry = y * ct + rz * st;
      // カメラへ近づく向きの距離
      const near = rz * ct - y * st;
      const p = CAMERA_DIST / (CAMERA_DIST - near);

      const sx = cx + rx * p * scale;
      const sy = cy - ry * p * scale;
      const size = 15 * p;
      const tw = 0.72 + 0.28 * Math.sin(frame * 0.18 + twinkle[i]!);
      g.globalAlpha = Math.max(0, Math.min(1, tw * (0.55 + 0.45 * p)));
      const [red, green, blue] = [0, 1, 2].map(
        (c) => prevColor[o + c]! + (curColor[o + c]! - prevColor[o + c]!) * t
      ) as [number, number, number];
      g.drawImage(spriteOf(red, green, blue), sx - size / 2, sy - size / 2, size, size);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }, [frame, width, height, steps, shapes, twinkle, cx, cy, scale]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      style={{ position: 'absolute', inset: 0, opacity }}
    />
  );
}

/** 出入りのフェード。in と out のフレーム数を指定する */
export function fade(frame: number, total: number, inFrames: number, outFrames: number): number {
  return interpolate(frame, [0, inFrames, total - outFrames, total], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
}
