/**
 * 紹介動画に使うアプリの画面を撮り直す。
 *
 *   pnpm --dir video capture
 *
 * 親ディレクトリのアプリを Vite で起動し、5 画面を 1920×1080 で撮って public/ に置く。
 * Playwright はアプリ側（親の node_modules の @playwright/test）のものを使う。
 * 3D はどの環境でもソフトウェア描画（SwiftShader）で撮り、GPU の有無で絵が変わらないようにする。
 * Playwright のブラウザが入っていない環境では CHROMIUM_PATH で手元の Chromium を指定できる。
 *
 * 画面の中の時計は止めておき、台本が必要な分だけ進める。日付も動きも毎回同じになり、描画の遅い環境でも
 * アプリからは 1 コマ 16ms に見えるので、解像度の自動調整や小窓の間引きが働かない。
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '../..');
const outDir = path.resolve(here, '../public');
const PORT = 5299;
const BASE = `http://localhost:${PORT}`;

/** 画面の中の日付と時刻（日本時間）。運航ページの見本の予定は開いた日を基準に作られ、この日なら大半が 4 月に収まる */
const NOW = new Date('2026-04-19T10:00:00+09:00');

/** 保存されている設定。暗い表示にし、操作欄を自動で隠さず、一度だけ出る案内はもう見たことにする */
const SAVED = {
  'astra-flock-theme': 'dark',
  'astra-flock-hud-autohide': 'false',
  'astra-flock-told': '{"stage":true,"ride":true}',
};

/**
 * ready は、中身が画面に出たことを示す要素と、その数。select は、その何番目を押すか（0 から数える）。
 * play は、出たあとに進める時間（ms）。
 * 観賞ページの canvas は、最初の 1 枚を描くときに置かれる。灯がともり切るまで 2 秒ほどかかる
 */
const SHOTS = [
  // ?f= で演目を指定できる（0 から数える）
  { path: '/?f=7', file: 'show.jpg', ready: ['#canvas-root canvas', 1], play: 3000 },
  // 機体目線：観客席の視点のまま、4 機の目線を小窓で重ねる
  {
    path: '/?f=0&pip=AS-090,AS-240,AS-400,AS-560',
    file: 'pov.jpg',
    ready: ['.pip-frame', 4],
    play: 3000,
  },
  { path: '/fleet', file: 'fleet.jpg', ready: ['.fl-filter', 6], play: 500 },
  // 3 番目の演目（円環）を選んでから撮る
  {
    path: '/choreography',
    file: 'choreo.jpg',
    ready: ['.form-item', 9],
    select: 2,
    play: 3000,
  },
  { path: '/schedule', file: 'schedule.jpg', ready: ['.sc-event', 1], play: 500 },
];

// このアプリの index.html の <title>。ポートに別のサーバーが居ても、その画面を撮らないための目印
const appHtml = await readFile(path.join(appDir, 'index.html'), 'utf8');
const APP_TITLE = appHtml.match(/<title>([^<]+)<\/title>/)?.[1];
if (!APP_TITLE) throw new Error('index.html has no <title>');

// ポートに既に何かが応答していたら始めない。別のチェックアウトで動いている同じアプリ（<title> も同じ）を
// 撮ってしまわないよう、起動前に確かめる
async function portAnswers(url) {
  try {
    await fetch(url, { signal: AbortSignal.timeout(1000) });
    return true;
  } catch {
    return false;
  }
}
if (await portAnswers(BASE)) {
  throw new Error(`port ${PORT} is already in use. Stop the server on it and try again.`);
}

// pnpm exec を挟むと終了の合図が vite まで届かず残るので、vite を node で直接起動する。
// 起動に失敗したとき（ポートが使用中など）に理由が分かるよう、エラー出力だけはそのまま流す
const viteBin = path.join(appDir, 'node_modules/vite/bin/vite.js');
const server = spawn(process.execPath, [viteBin, '--port', String(PORT), '--strictPort'], {
  cwd: appDir,
  stdio: ['ignore', 'ignore', 'inherit'],
});
let serverExit = null;
server.on('exit', (code, signal) => {
  serverExit = { code, signal };
});

// finally は終了シグナルでは走らないので、Ctrl-C や kill、端末を閉じたときもここで vite を止めてから終わる
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.once(signal, () => {
    server.kill();
    process.exit(1);
  });
}

async function waitForServer(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (serverExit) {
      throw new Error(
        `vite exited before it was ready (code ${serverExit.code}). Is port ${PORT} already in use?`
      );
    }
    let html = null;
    try {
      const res = await fetch(url);
      if (res.ok) html = await res.text();
    } catch {
      // まだ起動していない
    }
    if (html !== null) {
      if (html.includes(APP_TITLE)) return;
      throw new Error(`port ${PORT} is serving something other than this app`);
    }
    await sleep(300);
  }
  throw new Error(`dev server did not start: ${url}`);
}

/** 画面の中の時計を ms だけ進める。細かく区切り、1 回の呼び出しが長くならないようにする */
async function advance(page, ms) {
  for (let left = ms; left > 0; left -= 160) await page.clock.runFor(Math.min(160, left));
}

async function failIfNoWebgl(page, shot) {
  if (await page.locator('.webgl-notice').count()) {
    throw new Error(`WebGL unavailable while capturing ${shot.path}`);
  }
}

/** 中身が出るまで、時計を 1 コマずつ進めながら待つ */
async function waitUntilReady(page, shot, timeoutMs = 60000) {
  const [selector, count] = shot.ready;
  const end = Date.now() + timeoutMs;
  while ((await page.locator(selector).count()) !== count) {
    await failIfNoWebgl(page, shot);
    if (Date.now() > end) throw new Error(`${shot.path}: ${selector} did not reach ${count}`);
    await page.clock.runFor(16);
    await sleep(100);
  }
}

async function capture(page, shot) {
  await page.goto(BASE + shot.path, { waitUntil: 'networkidle' });
  await waitUntilReady(page, shot);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // マウスを使わずに押す。カーソルが乗った見た目を、絵に残さないため
  if (shot.select !== undefined) {
    await page.locator(shot.ready[0]).nth(shot.select).dispatchEvent('click');
  }
  await advance(page, shot.play);
  await failIfNoWebgl(page, shot);
  // 進めている間に小窓が減るなど、中身が変わっていないか
  const [selector, count] = shot.ready;
  if ((await page.locator(selector).count()) !== count) {
    throw new Error(`${shot.path}: ${selector} changed while playing`);
  }
  return page.screenshot({ type: 'jpeg', quality: 88 });
}

try {
  await waitForServer(BASE);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  // 途中で失敗しても（WebGL が使えないと分かったときなど）ブラウザを必ず閉じる
  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: 1,
      locale: 'ja-JP',
      timezoneId: 'Asia/Tokyo',
      colorScheme: 'dark',
      reducedMotion: 'no-preference',
    });
    await context.addInitScript((saved) => {
      for (const [key, value] of Object.entries(saved)) localStorage.setItem(key, value);
    }, SAVED);
    const page = await context.newPage();
    await page.clock.install({ time: NOW });
    await page.clock.pauseAt(NOW);
    // 全部撮れてから書き出す。途中で失敗したときは public/ の画面を新旧混ぜずに、元のまま残す。
    // 書き出しは同期で行い、Ctrl-C などの合図が 5 枚の途中に割り込まないようにする
    const captured = [];
    for (const shot of SHOTS) {
      captured.push({ file: shot.file, data: await capture(page, shot) });
      console.log('captured', shot.file);
    }
    for (const { file, data } of captured) writeFileSync(path.join(outDir, file), data);
  } finally {
    await browser.close();
  }
} finally {
  server.kill();
}
