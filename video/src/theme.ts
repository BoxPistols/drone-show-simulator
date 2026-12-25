import { loadFont } from '@remotion/fonts';
import { staticFile } from 'remotion';

// 題字と演目名の明朝（Shippori Mincho）はアプリと同じ。アプリのほかの文字は端末の書体で出るが、
// 動画は書き出す環境で変わらないように、日本語の本文を Noto Sans JP、英字の飾りを Poppins に決めている。
// 動画で使う文字だけの woff2 を public/fonts に置いてある（scripts/fonts.mjs で作る）。
// 書き出しはネットワークに頼らない
export const FONT_MINCHO = 'Shippori Mincho';
export const FONT_DESIGN = 'Poppins';
export const FONT_SANS = 'Noto Sans JP';

const FILES: { family: string; file: string; weight: string }[] = [
  { family: FONT_MINCHO, file: 'shippori-mincho-500', weight: '500' },
  { family: FONT_DESIGN, file: 'poppins-300', weight: '300' },
  { family: FONT_DESIGN, file: 'poppins-400', weight: '400' },
  { family: FONT_DESIGN, file: 'poppins-500', weight: '500' },
  { family: FONT_SANS, file: 'noto-sans-jp-400', weight: '400' },
  { family: FONT_SANS, file: 'noto-sans-jp-500', weight: '500' },
];
for (const f of FILES) {
  void loadFont({
    family: f.family,
    url: staticFile(`fonts/${f.file}.woff2`),
    weight: f.weight,
    format: 'woff2',
  });
}

/** 動画の配色。機体の色はアプリの演目の色を使う（DroneCloud.tsx） */
export const COLORS = {
  sky0: '#02030a',
  sky1: '#070a1a',
  sky2: '#0e1530',
  ink: 'rgba(10, 14, 28, 0.82)',
  hair: 'rgba(255,255,255,0.10)',
  text: '#e8eef6',
  textDim: 'rgba(232,238,246,0.62)',
  glow: '#31a9c7',
  pink: '#ff69b4',
} as const;
