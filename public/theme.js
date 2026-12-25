/*
 * 最初の描画より前に明暗を決める。読み込みの一瞬だけ逆の色が見えるのを防ぐため、<head> で同期に読む。
 * CSP が script-src 'self' なので、インラインではなく同じサイトの別ファイルにしている。
 * 規則と色は src/hooks/theme.ts と同じにする（src/hooks/theme.test.ts がこのファイルを実行して突き合わせる）。
 */
(function () {
  var root = document.documentElement;
  var stage = window.location.pathname === '/';
  var choice = null;
  try {
    choice = window.localStorage.getItem('astra-flock-theme');
  } catch (e) {
    // 保存領域が使えない設定では、端末の明暗に合わせる
  }
  var dark =
    stage ||
    choice === 'dark' ||
    (choice !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  root.setAttribute('data-theme', dark ? 'dark' : 'light');
  if (stage) root.setAttribute('data-stage', '');
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', stage ? '#02030a' : dark ? '#282a2b' : '#ffffff');
})();
