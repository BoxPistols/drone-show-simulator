# Astra Flock — Drone Show / 星群

ドローンの多数機管理の実験です。660 機の編隊をブラウザで描画し、機体ごとの状態管理、振り付け、運航スケジュールまでを 1 つのアプリで試しています。作者のドローン関連プロジェクトで、多数の機体をまとめて扱う画面と仕組みを検証する場として作っています。

- **観賞** (`/`): 夜の湾を背にした 660 機 × 9 演目の編隊を Three.js で描画。観客席・機体目線・一周の視点
- **機体管理** (`/fleet`): 660 機の格子と一覧。状態と機体番号で絞り込み、機体ごとの詳細（電池・測位・9 演目での位置・整備の記録）を見る。データは乱数の種を固定した見本
- **振付** (`/choreography`): 演目の並び・長さ・高さ・色などの編集と、機体ごとの飛行経路 JSON の書き出し
- **運航スケジュール** (`/schedule`): 公演・リハーサル・整備の月カレンダー。予定の追加、当日までの確認、担当の返事、`.ics` と CSV への書き出し。見本の予定は開いた日に合わせて作る

**デモ: https://drone-show-astra-flock.vercel.app/**

[![test](https://github.com/BoxPistols/drone-show-simulator/actions/workflows/test.yml/badge.svg)](https://github.com/BoxPistols/drone-show-simulator/actions/workflows/test.yml)

![観賞画面: 夜の湾の上で、660 機が球体を描いている](docs/images/show-sphere.jpg)

## 見どころ

- **機体を指定して、その機体の目線で見る / 最大 4 機を同時に見る**: 3D 画面の点をクリック（タップ）するか ID を入力して乗る機体を選び、機体管理の詳細から「この機体の視点で見る」で直接開ける（`?pov=AS-042` で共有可）。他の機体の目線は小窓で最大 4 つ（スマートフォンは 2 つ）同時に表示し、WebGL の context は 1 つのまま render target と scissor で描く。重いときは本体より先に小窓の更新を間引き、数を減らす — 選択 [`picking.ts`](src/routes/show/picking.ts)、小窓の配置と間引き [`pip.ts`](src/routes/show/pip.ts)、ID の対応 [`src/lib/droneId.ts`](src/lib/droneId.ts)（いずれも単体テスト済み）、描画 [`pipRenderer.ts`](src/routes/show/hooks/pipRenderer.ts)
- **非力な端末でも止まらない適応品質**: フレーム時間を測って解像度を 1.5 倍から 0.75 倍まで自動で下げ、それでも遅ければ軽量モードへ切り替える — [`src/routes/show/hooks/resolution.ts`](src/routes/show/hooks/resolution.ts)（判定ロジックは単体テスト済み）、描き直しの判断は [`useDroneShow.ts`](src/routes/show/hooks/useDroneShow.ts)
- **端末の速さで変わらない動き**: 機体の位置は再生位置（秒）だけから計算するので、描画の回数が違っても同じ姿になる。切り替えは 4.5 秒前に動き出し、10 秒で次の形に着く — 動き [`flock.ts`](src/routes/show/hooks/flock.ts) / [`formationMotion.ts`](src/lib/formationMotion.ts)、どの機体がどこへ飛ぶかの割り当て [`matching.ts`](src/lib/matching.ts)（いずれも単体テスト済み）
- **素材ファイルの無い景色**: 空・海・対岸の街・つり橋・船・星は、画像や 3D モデルを読み込まず、すべて計算で作る — [`src/routes/show/scene/`](src/routes/show/scene/)
- **機体どうしの最小距離を保証する演目生成**: 9 演目の座標を純粋関数で作り、全演目で機体間 1.5m 以上をテストで確かめている。先頭から終わりまでの切り替えの途中も 1.5m 以上（終わりから先頭へ戻るときと、演目を飛ばして移るときは保たない） — [`src/lib/formations.ts`](src/lib/formations.ts) / [`formations.test.ts`](src/lib/formations.test.ts)
- **CSP とテストで守る配信**: CSP `script-src 'self'` などのセキュリティヘッダ（[`vercel.json`](vercel.json)）、Vitest の単体テストと Playwright + axe の E2E / アクセシビリティ検査を CI で毎 PR 実行（[`.github/workflows/test.yml`](.github/workflows/test.yml)、[`e2e/`](e2e/)）

## クイックスタート

```bash
pnpm install   # Node 22+ / pnpm
pnpm dev       # http://localhost:8080
```

ビルド・テストのコマンドは [開発コマンド](#開発コマンド) を参照。

`drone-show-simulator.vercel.app` は旧 URL で、上記デモへ 307 redirect します。

---

## 機能ハイライト

### 観賞 (`/`)
- 演目: 球体 → 単螺旋 → 円環 → 波紋 → **熊** → 二重螺旋 → 立方体 → 心臓 → **銀河 (フィナーレ)**
- 機体の灯は 1 機 1 点。背景は夜の湾（空・星・海・対岸の街・つり橋・船）で、空は夜・黄昏・夜明けから選べる
- **操作欄**: 再生・演目・視点・音・設定・全画面を下の 1 本にまとめる。演目の帯は幅が長さを表し、押すとその演目の先頭へ移る。**演目名を押すと 9 演目の一覧** が開き、始まる時刻を見て選べる（帯を置けない横向きの携帯でも同じ）。再生中に 4 秒操作しないと消え、触ると戻る（部品の上にマウスがある間は消えない。開いた直後は、舞台が描けてから数える）。`H` で消したときは、画面を押すか `H` で戻る
- **視点**: 既定は観客席（海面から 6m、編隊から 320m）から見上げる。ドラッグで向き、ホイールか 2 本の指で距離を変える。触らなければ、演目の正面を中心に左右 25 度を 72 秒で 1 往復する。自分で向きを選ぶと、演目が変わってもその向きを中心に往復し、空いた所を 2 回押すと正面へ戻る。縦長の画面では、編隊が横に切れない距離まで下がる。**機体目線** は機体のカメラから編隊を見る（ドラッグで見回し、ホイールか 2 本の指で画角）。**一周** は編隊のまわりを 36 秒で回る
- **機体の指定**: 点を押すとその機体に乗る（ドラッグとは区別）。マウスを重ねると機体 ID の札が出る。設定の「機体を指定」に `AS-123` や `123` を入力しても乗れる（↑↓ で ID を送る）
- **小窓（PiP）**: 他の機体の目線を最大 4 つ同時に表示（幅 480px 以下は 2 つ）。Shift + クリックか「小窓に追加」で足し、小窓を押すとメインと入れ替わる。各小窓に機体 ID と高さを文字でも出す。軽量モードでは出さない
- **アンビエント音楽**: 音源ファイルを持たず Web Audio で生成（パッド + 風 + 鈴 + ステレオディレイ）。演目ごとに和音が移る。操作欄か設定で入れ、音量は設定で変える。初めて入れたときだけコードを読み込む
- **軽量モード** (設定): 解像度の上限を 1 倍にし、残像・海の波と映り込み・近い機体の形を省き、星を半分にする。描画が間に合わない端末では自動で切り替わる
- **線の表示** (設定): 夜景の代わりに、同じ舞台を白黒の線と点だけで描く。編隊を囲む枠と海面からの高さ、50m 間隔の海面の升目が出る。既定では切ってあり、ほかの設定はそのまま残る
- `?f=<0..8>&speed=<n>` で URL deep-link、`?pov=AS-042&pip=AS-010,AS-200` で機体目線と小窓を共有（操作に合わせて URL も書き換わる）、localStorage で設定永続化（URL で渡した速さと、機体目線は保存しない）

![小窓: 銀河の編隊を、観客席と 4 機の目線で同時に見ている](docs/images/per-drone-view-1280.jpg)

### 振付エディタ (`/choreography`)
- 演目の **追加 / 複製 / 削除 / 並べ替え** と、元に戻す・やり直す
- 高さ・広がり・機数・移る長さ・動きの曲線・色を変えると、プレビューにすぐ出る。プレビューは観賞ページと同じ形・同じ湾を、WebGL を使わず 2D の canvas に観客席から見た絵として描く
- 長さは設定のつまみか、タイムラインの帯の右端（ドラッグ、または `←→`）で変える。後ろの演目の始まりは自動でずれる
- 機数の下に、飛ばせる機体の数と予備・不足を 1 行で出す。数は機体管理の整備中を除いた数で、運航ページと同じ
- 先頭からの **通し再生**、再生位置への移動、拍の線（BPM）に合わせた再生位置の吸着（拍の 0.2 以内）
- **音源の読み込み** と波形の表示（Web Audio の `decodeAudioData`）。曲の名前と長さを操作欄に出し、再生に合わせて鳴らす
- **保存と読み込み**: ブラウザへの保存（この端末だけ。観賞ページの 9 演目は変わらない）、名前付きプリセット、演目の JSON（`astra-flock-show/1`）。読むときに範囲の外の値を直し、BPM が書かれていないファイルでは今の BPM を残す
- **機体書出**: 機体ごとの飛行経路 JSON（`astra-flock-flightpath/1`、位置は m、海面が高さ 0）

### 機体管理 (`/fleet`)
- 状態ごとの機体数（押すと絞り込み。格子の印の凡例も兼ねる）と、機体番号の検索（全角でも可）
- 格子と一覧の切り替え。一覧は見出しを押すと並べ替わる
- 格子の印にマウスを重ねると、番号・状態・電池が出る。詳細を開いたまま矢印で動くと、次の機体に差し替わる
- 詳細: 電池・測位・電波・温度、9 演目それぞれでの位置と高さ、整備の記録。「整備に入れる / 終える」は localStorage に残り、運航ページの「飛ばせる機体」の数にも効く。「記録を保存」でテキストに書き出す
- 「この機体の視点で見る」で観賞ページをその機体の目線で開く（機体 ID と点群の番号の対応は `src/lib/droneId.ts` に一本化）
- 表示の状態は URL に残る（`?view=table&filter=maint&q=04&id=AS-042`）

### 運航スケジュール (`/schedule`)
- 月カレンダーと、選んだ日の予定。同じ日に何件でも入る
- 日付のすぐ下に、残りの日数・使える機体・確認の進みを 1 行で出す（例：「あと4日　機体 650 / 660　確認 3 / 6」）
- 予定の追加・編集・削除、当日までの確認の印は localStorage に残る。見本の予定は隠せる。架空の担当とその返事は、見本の予定にだけ付く
- 端末のカレンダーに入れる `.ics`、一覧の CSV（Excel で開ける BOM 付き）、招集の文面のコピー
- 使う機体の数を機体管理の整備中の数と突き合わせ、足りなければ知らせる（整備の予定では比べない）

### キー操作

入力欄に文字を打っている間は、下の 1 文字のキーは効かない（日本語入力の変換中の `Enter` でも確定・送信しない）。

| ページ | キー | 動き |
|---|---|---|
| 観賞 | `Space` / `←` `→` / `1`〜`9` | 再生・一時停止 / 前・次の演目 / その番号の演目へ |
| | `+` `-` | 再生の速さ |
| | `C` / `V` / `[` `]` | 視点を切り替える / 別の機体に乗る / 前・次の番号の機体に乗る |
| | `Shift` + 矢印 / `PageUp` `PageDown` / `Home` | 見る向き / 近づく・離れる / 演目の正面へ戻る |
| | `H` / `T` / `F` | 操作欄を隠す・出す / 設定 / 全画面 |
| | `M` / `S` / `?` / `Esc` | 音楽 / 画像を保存 / 操作の一覧 / 閉じる |
| 振付 | `Space` / `Ctrl`(`⌘`)+`S` | 再生・一時停止 / このブラウザに保存 |
| | `Ctrl`(`⌘`)+`Z` / `Shift` を足すか `Ctrl`(`⌘`)+`Y` | 元に戻す / やり直す |
| | 演目の一覧で `↑` `↓` / `Alt` + `↑` `↓` | 演目を選ぶ / 並べ替える |
| 機体 | 矢印・`PageUp` `PageDown`・`Home` `End` | 格子と一覧の中を動く（タブで止まるのは 1 か所だけ） |
| | `Enter` / `Esc` | 詳細を開く / 閉じる |
| 運航 | 矢印 / `PageUp` `PageDown` | カレンダーの日を動く / 月を動く |
| | `Ctrl`(`⌘`)+`Enter` | 予定の入力欄で保存 |

### 明暗の切り替え
- 上のメニューの右端で「端末に合わせる / 明るい / 暗い」を選ぶ（初期値は端末の設定）。観賞ページと振付のプレビューは夜の舞台なので常に暗い
- 色は `src/styles/tokens.css` の変数にまとめ、`<html data-theme>` で切り替える。CSP でインラインスクリプトを使えないので、`public/theme.js` を `<head>` で読み、最初の描画より前に決める

---

## デプロイ (Vercel)

`vercel.json` で Vite preset を明示。リポジトリを Vercel に接続すれば自動デプロイ。

| 設定 | 値 |
|---|---|
| Framework | `vite` |
| Build Command | `pnpm build` |
| Output Directory | `dist` |
| SPA fallback | `/(.*) → /index.html` |

セキュリティヘッダ一式 (HSTS / CSP / COOP / X-Frame-Options / Permissions-Policy) も `vercel.json` に集約。CSP は `script-src 'self'` のみで `unsafe-eval` 不要 (Vite ビルド済 JS のため)。

---

## アーキテクチャ

```
src/
├── main.tsx              ─ React + React Router エントリ
├── routes/
│   ├── show/             ─ 観賞。hooks/（動き・カメラ・灯・品質）+ scene/（空・海・街）+ components/（操作欄・設定）
│   ├── choreography/     ─ store + components + 2D canvas のプレビュー + audio sync
│   ├── fleet/            ─ 格子 / 一覧 / 絞り込み / 機体の詳細
│   ├── schedule/         ─ Calendar + EventDetail + EventForm
│   └── NotFoundPage.tsx  ─ 404 (React Router catch-all)
├── components/           ─ 共通 UI primitives + icons
├── hooks/                ─ 明暗・URL・日付・保存など、ページをまたいで使うもの
├── lib/                  ─ 演目の座標と動き・機体の割り当て・色・書き出しの形式・見本の機体 (純粋関数)
├── data/                 ─ 見本の運航の予定（開いた日に合わせて作る）
├── styles/               ─ tokens.css（色と大きさ・明暗）+ chrome.css（上のメニュー）+ controls.css（ボタンなどの部品）+ global.css + reset.css
├── types/
└── test/                 ─ vitest setup
```

ルーティングは React Router v6。各 route 配下に専用 components/ + hooks/ + types.ts。

---

## 3D の作り

1 単位 = 1m、海面が y = 0。編隊の中心は原点の真上にあり、街は -z の側、観客席は +z の側に置く。湾・街・橋はどれも架空の物で、実在の場所ではない。乱数の種を固定しているので、いつ開いても同じ景色になる。

**編隊とカメラ** — `src/lib/` と `src/routes/show/hooks/`

| 部品 | 作り方 | 場所 |
|---|---|---|
| 形と動き | 9 演目の座標、演目の間の回転や波、次の形への割り当て | `lib/shapes.ts` `formationMotion.ts` `matching.ts`、`hooks/flock.ts` |
| 灯 | 1 機 1 点。芯とにじみを同じ点の中で計算し、重なりはスクリーン合成（何枚重なっても白い塊にしない） | `hooks/droneLights.ts` `trails.ts` |
| 近い機体 | 機体目線で近くにいる機体だけ、本体と腕の形を描く | `hooks/droneBodies.ts` |
| 線の表示 | 夜景と同じ箱・山・岸の座標から線を作る別の場面。切り替えたときに初めて作り、奥の線は面で隠す。動く船は描かない。機体の点は実物より大きい | `scene/wire.ts` `wireLines.ts` `wireLook.ts` |
| カメラ | 観客席・機体目線・一周と、その切り替え | `hooks/cameraRig.ts` |

**景色** — `src/routes/show/scene/`。深度を使わず、奥から決まった順に塗る。振付のプレビュー（`choreography/scene2d.ts`）も同じ街を使う

| 層 | 作り方 | 場所 |
|---|---|---|
| 空と海 | 画面を水平線で 2 つに分け、水平線に近いほど細かい網（空と海のそれぞれに横 48 × 縦 56）を張る。空と、波の無い海（軽量モード）は網の点で色を求めて間をつなぎ、波のある海だけを画素ごとに計算する。どの高さ・向きでも水平線が途切れない。空の色は小さな表に焼き、海の映り込みと街のかすみも同じ表を読む | `sky.ts` `backdrop.ts` `waves.ts` |
| 海の映り込み | 機体 660・街の灯 548・街並み 77 の光を、縦に伸びた筋として縦 80 画素の描画先に足し合わせ、波の傾きの分だけずらして読む | `reflections.ts` `roofline.ts` |
| 街・橋・山・船 | 箱 621 個と山 3 つ、岸から奥の陸を 1 つのメッシュ（三角形 7,046 枚）にまとめ、遠い順に上から塗る。湾の内側から決して見えない壁は作らない。窓明かりは起動時に作る 512×256 の画像 1 枚。編隊の真後ろになる方位は高い建物を避け、後ろに建物が重なる機体を 9 演目の平均で約 3.5% に抑える | `city.ts` `town.ts` `harbor.ts` `cityMesh.ts` |
| 街と岸の灯 | 733 個。観客席から見て手前の建物に隠れる灯は、起動時に除く。画素より細い灯は広げ、その分だけ暗くする（動いたときのちらつきを防ぐ） | `sightline.ts` `skyline.ts` |
| 通りの灯 | カメラが高さ 30m より上にあるときだけ、街灯の並びの画像（256×256 で 480m 四方）を陸に敷く。それより低い視点では並びが見分けられないので、画像の平均の明るさで塗る | `groundLights.ts` `skyline.ts` |
| 星 | 方角と明るさのばらついた点 900 個 | `stars.ts` |

### 出典のある式と、見た目で決めた値

コードのコメントでは、式に出典がある物は出典を、絵を見て決めた値は「見た目」と書いて区別している。

| 式 | 出典 | 使う所 |
|---|---|---|
| 画面の値（sRGB）と線形の明るさの変換 | IEC 61966-2-1 | `scene/glsl.ts`、`lib/colorRamp.ts` |
| 海面の反射率（水の正面の反射率は 0.02） | Schlick の近似 | `scene/backdrop.ts`、`choreography/sea.ts` |
| 海面の傾きのばらつきと、灯のきらめき | Cox・Munk（1954） | `scene/optics.ts` `reflections.ts`、`choreography/sea.ts` |
| 薄明の空の明るさの割合（色は見た目） | Hillaire（2020）の大気の係数 | `scene/sky.ts` |
| 波の進む速さ ω = √(g·k) | 深い水の波の式 | `choreography/sea.ts` |
| 距離の 2 乗の和を減らす割り当て | Turpin・Michael・Kumar（2014） | `lib/matching.ts` |

見た目で決めた値の主な物は、空の色、街・橋・船の大きさと並び、灯の直径とにじみの形、映り込みの強さ、残像の濃さ、カメラの往復と一周の速さ、もやの距離。高い建物の赤い灯は、国内の航空障害灯の基準（60m 以上）に合わせた。機体の寸法・速さ・電池なども見本の値で、特定の製品の仕様ではない。

### 実物との対応と、正確さの限り

景色は架空で、編隊は計算で作った座標です。**実際の公演の安全の確認には使えません。**

| 画面の物 | もと | 実物との対応 |
|---|---|---|
| 編隊の形と動き | 計算で作った座標（`lib/shapes.ts` `lib/formationMotion.ts`）。単位は m | 形・間隔・移る速さは、画面の中の値としてそろっている。機体の性能、風、測位のずれは入っていない |
| 機体どうしの間隔 | 1.5m 以上をテストで確かめている（`lib/formations.test.ts`） | 画面の中の点どうしの距離。1.5m はこのアプリで決めた値で、実際の機体で安全な間隔ではない |
| 灯の大きさと明るさ | 見た目で決めた値 | 実物の灯を測ったものではない |
| 海・空・反射 | 上の表の式と、見た目で決めた値 | 傾向は式に沿う。特定の日時や場所の再現ではない |
| 湾・街・橋・船 | 乱数の種を固定して作った架空の物 | 実在の場所と対応しない |
| 機体の一覧・電池・整備・予定 | 見本のデータ | 実在の機体や公演の記録ではない |

**実物に合わせるとき**

| 合わせる物 | 直す所 |
|---|---|
| 間隔 | 機体の大きさと測位のずれから要る間隔を決め、`lib/formations.test.ts` の基準と形の大きさを一緒に変える |
| 速さ | 振付の画面に出る「最大 m/s」が機体の上限を超えないように、移り変わりの時間を延ばす。加速の上限は確かめていない |
| 場所 | 書き出す飛行経路 JSON は、海面を高さ 0 とした m の座標で、緯度・経度を持たない。会場の基準点の緯度・経度・標高と、正面の方位を決めて変換する作業が要る |
| 灯の見え方 | 実物を、客席と同じ距離から撮った写真と見比べ、`hooks/droneLights.ts` の値を直す |

---

## パフォーマンス方針

「それなりの環境でなくても見られる」ことを最優先にしている。手を入れるときは次を守る。

**読み込み**
- ページは route 単位で分割（`main.tsx` の `lazy`）。Three.js（gzip で約 117KB、観賞ページが読む JS の半分弱）は観賞ページだけが読み、`/fleet` `/choreography` `/schedule` では一切ダウンロードしない（E2E で担保）
- `index.html` にインラインの最小 CSS と読み込み表示を置き、JS が届く前から画面を出す。React 側は同じ見た目の `HydrateFallback` で引き継ぐ
- Web フォントは `preload` で取得だけ始め、`main.tsx` が適用する（描画をブロックしない）。CJK フォントは 1 ウェイトで数百 KB になるため、題字と演目名の明朝（Shippori Mincho 500）だけに使い、ほかの文字は端末の書体で出す
- `/assets/*` はハッシュ付きなので `Cache-Control: immutable`（`vercel.json`）

**観賞ページ (WebGL)** — `src/routes/show/hooks/` と `src/routes/show/scene/`
- `useDroneShow.ts` は「いつ・何を描き直すか」だけを決める。タブが隠れたら止まり、一時停止中はカメラが止まった時点で描画もやめる
- 操作の部品を先に画面へ出し、そのあとで舞台を作る。シェーダーの準備を待つ間も操作でき、後ろには、既定の視点の舞台に色と水平線の高さを合わせた空と海を見せる。準備の終わりを先に聞ける `KHR_parallel_shader_compile` の無い端末では、待たずに描き始める
- 演目の座標は、使う演目までをその場で求め、残りは描き始めてから 1 つずつ求める（`lib/formations.ts`）。9 演目ぶんをまとめて求めると 0.11〜0.15 秒かかる（GPU の無い環境のブラウザで測った値）
- WebGL の context は 1 つ。`antialias` と `preserveDrawingBuffer` は切る（点には効かず、モバイル GPU で高くつく）。建物・橋・山の輪郭は、シェーダーの中で輪郭の画素だけをなじませる（`scene/skyline.ts` の `RIM`）。画像の保存は、描いた直後の同じタスクで読み出す
- 解像度は devicePixelRatio 1.5 倍を上限に、フレーム時間を測って 0.75 倍まで自動で下げる（`hooks/resolution.ts`、単体テスト済み）。描く時間が画素の数に比例するとして、間に合う見込みの大きさまで一度に下げる。判定は 90 枚ごと、遅い端末では 3 秒ごと。「遅い」の基準は表示装置のリフレッシュ間隔の推定値から決め、30Hz の表示を過負荷と誤判定しない。下限でも遅ければ軽量モードへ切り替えて知らせる。この自動切替は今回の表示だけで、保存される設定には書かない
- 背景の描き込みは 3 段（`quality.ts`、`scene/environment.ts`）。解像度が 1 倍を下回ると波と映り込みを減らし、軽量モードでは波のある海の層を消して、空の層が波の無い海も一緒に描く。どちらのシェーダーも最初に用意するので、切り替えで止まらない
- 画面いっぱいに塗る物は、1 画素あたりの計算がそのまま重さになる。画面の上でなめらかに変わる量（空・もや・波の粗さ・編隊の照り返し）は網の点で計算し、画素では間をつなぐだけにする（`scene/backdrop.ts`）
- 描画の呼び出しは、既定の視点で 1 コマ 8 回（映り込みの下描き 2 回を含む）、軽量モードで 5 回。高さ 30m より上から見ると、通りの灯の層が加わって 9 回になる。映り込みの筋は、インスタンス描画にせず 1 つの頂点の並びにまとめる（GPU の無い環境では、1 つずつに描画の準備が要って遅くなる）
- 空・窓明かり・波・街の灯の画像は起動時に 1 回だけ作り、動く物は秒だけから決まる。外部の画像や 3D モデルは読まない
- 材料は自分で画面の値（sRGB）を書く（`scene/glsl.ts` の `toScreen`）。three の色変換に任せると、小窓と本体で光のふちの明るさが食い違う
- 灯を塗る量は、重なりも数えて画面の 3 分の 1 枚分ほどになるので、画素ごとのべき乗と指数を使わない（`droneLights.ts` の `rootToScreen`）。点の大きさには上限（画面の高さの 7%。縦長では幅を基準にする）を設け、カメラの隣の機体が画面いっぱいの光にならないようにする
- 小窓は、同じ renderer で各小窓の render target に描いてから scissor / viewport で貼る。重いときは「小窓の更新を 2〜3 フレームに 1 回へ間引く → 小窓を 1 つずつ減らす → 本体の解像度を下げる → 軽量モード」の順に落とす（`pip.ts` の `createPipBudget`、単体テスト済み）
- 半透明の UI に `backdrop-filter`（ぼかし）は使わない。動き続ける canvas の上では毎フレームぼかし直しになる
- 操作欄の時刻の更新は 5 回/秒。各部品は `memo` 化し、更新のたびにページ全体を描き直さない
- 音楽は Web Audio のノード十数個で生成する（音声スレッドで動き、JS は数秒に一度鈴を鳴らすだけ）。AudioContext は利用者の操作の中で作り、タブが隠れたら止める

**振付エディタ**
- 再生時計は ref（`clock.ts`）で持ち、React の state は 15 回/秒だけ更新する。プレビュー canvas は自前の `requestAnimationFrame` で時計を直接読む。シークは時計の `version` を上げるので、一時停止中でも読み手は描き直すべきと分かる
- 灯は色ごとに作った画像（`lib/glowSprite.ts`）を `drawImage` する（全面 `blur` はしない）。演目の色は観賞ページと同じ `formationColors()`（`lib/formations.ts`）から取る
- 背景の空と街は、大きさが変わったときだけ canvas に焼き、毎フレームは画素の境目にそろえて貼るだけにする。大きさは `ResizeObserver` で変わったときだけ取り直す
- 背景を焼くのは、ページが画面に出たあと。1 度に続けるのは 12ms ほどで、その合間に表示と操作に応える（`drawFrame.ts` の `stageSteps`）。できるまでは、同じ色の空と海を CSS で見せる
- 1 コマにかかった時間の 4/3 倍がたつまで、次のコマを描かない（`pace.ts`、単体テスト済み）。canvas を塗るのに時間のかかる端末でも、メインスレッドの 4 分の 1 が操作のために空く
- ビートグリッド（最大 2000 本）、波形（200 本）、演目リスト、インスペクターは入力が変わらない限り描き直さない

**測った値（観賞ページ）**

2026 年 12 月 25 日に、GPU の無い環境で測った。Chromium が CPU で描き、4 つのコアをほかの作業と分け合った状態なので、GPU のある端末の速さではなく、場面どうしの重さを比べるための値。演目は熊で、1 回 16 コマを 4 回（※ は 3 回）測った中央値。

| 場面 | 描く画素 | 描画の呼び出し | JS | 描画の処理の CPU 時間 |
|---|---|---|---|---|
| 観客席 | 1440×900 | 8 回 | 1.6ms | 99ms |
| 観客席、自動で解像度が 0.75 倍になった後 ※ | 1080×675 | 8 回 | 1.3ms | 58ms |
| 軽量モード | 1440×900 | 5 回 | 0.6ms | 32ms |
| 光の残像あり ※ | 1440×900 | 9 回 | 1.7ms | 104ms |
| 機体目線と小窓 4 つ ※ | 1440×900 | 39 回 | 2.7ms | 123ms |
| 携帯（390×844、1.5 倍） | 585×1266 | 8 回 | 1.0ms | 59ms |

この環境では、開いてから操作の部品が見えるまで 0.5 秒、舞台の最初の 1 枚が出るまで 2.2 秒かかる（1280×720、4 回の中央値）。舞台が現れてから約 4.5 秒で解像度が 0.75 倍になり、約 10 秒で軽量モードへ切り替わる。

## セキュリティ

- CSP `default-src 'self'` 基線 + `script-src 'self'` (CDN 経由スクリプト無し)
- Google Fonts (`fonts.googleapis.com` / `fonts.gstatic.com`) のみ style/font で許可
- HSTS / X-Frame-Options DENY / COOP same-origin / Referrer-Policy `strict-origin-when-cross-origin`
- localStorage 入出力は JSON.parse 失敗時にデフォルト fallback

---

## 開発コマンド

| Command | 内容 |
|---|---|
| `pnpm dev` | Vite dev サーバー (HMR, http://localhost:8080) |
| `pnpm build` | 本番ビルド → `dist/` |
| `pnpm preview` | build 成果物のローカル配信 (http://localhost:8080) |
| `pnpm typecheck` | `tsc -b --pretty` |
| `pnpm lint` | ESLint (`--max-warnings=0`) |
| `pnpm lint:fix` | ESLint + autofix |
| `pnpm format` / `format:check` | Prettier |
| `pnpm test` | Vitest (905 件) |
| `pnpm test:watch` / `test:coverage` | watch / カバレッジ |
| `pnpm test:e2e` | Playwright E2E (54 件, chromium) |
| `pnpm test:e2e:install` | chromium ブラウザ初回取得 |
| `pnpm test:e2e:ui` | Playwright UI モード |
| `pnpm replay <file>` | flightpath JSON の CLI 再生デモ |

### pre-commit

`husky` + `lint-staged` で staged ファイルのみ:
- `*.{ts,tsx}` → `eslint --fix --no-warn-ignored` + `prettier`
- 他 → `prettier`

Vitest / E2E は CI 側で担保。

---

## 紹介動画

36 秒の紹介動画を [Remotion](https://www.remotion.dev/) で作っています（`video/`）。横長（1920×1080）と SNS 用の縦長（1080×1920）の 2 本で、音楽付きです。
アプリとは別パッケージで、ビルドや CI には含まれません。点群はアプリの `src/lib/formations.ts` の座標を、音楽はアプリのアンビエント音楽と同じ音階（`src/routes/show/audio/scale.ts`）をそのまま使います。

```bash
cd video && pnpm install && pnpm render
# → video/out/astra-flock-intro.mp4、video/out/astra-flock-intro-vertical.mp4
```

詳しくは [`video/README.md`](./video/README.md)。

## CI

`.github/workflows/test.yml` (push to main / 全 pull_request):
- `test` job: lint → typecheck → format:check → vitest → replay syntax → build
- `e2e` job (`needs: test`): chromium キャッシュ → build → playwright → report artifact

---

## 開発プロセス: Claude Design → Claude Code

- **デザイン**: Claude Design (claude.ai/design) で HTML/CSS/JS のプロトタイプとして作成し、ハンドオフ用の指示書付きで書き出した。指示書は [`docs/claude-design-handoff.md`](docs/claude-design-handoff.md) に保存している（プロトタイプ本体は React 化の完了後に #46 で削除）
- **実装**: Claude Code でプロトタイプを動かしたまま段階的に置き換えた。Vite + TypeScript の土台（#31）→ 共通 UI（#39）→ 観賞・振付・機体・運航の各ページ（#40–#43）→ Playwright + axe の E2E（#44）→ pre-commit と CI（#45）→ SPA としてのデプロイ切替（#46）。1 段階 1 PR で進めた
- **記録**: main の 59 コミット中 57 件に Claude の Co-Authored-By が付いている（`git log` で確認可能）。人は方針の決定・レビュー・マージを担当

## ライセンス

All rights reserved. ポートフォリオとして閲覧用に公開しています。GitHub 上での閲覧はできますが、コードの使用・複製・改変・再配布・転用は、事前の書面による許可がない限り禁止です。詳細は [`LICENSE`](LICENSE)。連絡先: https://asagiri-design.carrd.co/

利用している外部ライブラリ（Three.js、React、React Router）とフォント（Shippori Mincho / Google Fonts）には、それぞれのライセンスが適用されます。紹介動画（`video/`）で使う Remotion には独自のライセンスがあり、従業員 4 人以上の会社で使う場合は有償のライセンスが必要です（[Remotion のライセンス](https://www.remotion.dev/license)）。動画に同梱した書体（Noto Sans JP、Poppins、Shippori Mincho）は SIL Open Font License 1.1 です。
