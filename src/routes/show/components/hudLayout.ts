/**
 * 観賞ページの部品の置き方。画面の大きさと設定の開閉だけから決まる計算で、DOM には触らない。
 * CSS（show.css の変数）・舞台の中心ずらし（useDroneShow の stageInset）・小窓の置き場（pip.ts）が
 * 同じ答えを使うので、片方の寸法だけを直して重なることがない。長さはすべて CSS の px。
 */
import { FULL_COLUMN_H, type PipArea, type PipRect } from '../pip';

export interface SafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export const NO_SAFE_AREA: SafeArea = { top: 0, right: 0, bottom: 0, left: 0 };

export interface HudLayoutInput {
  width: number;
  height: number;
  settingsOpen: boolean;
  /** 端末の切り欠きやホームバーの幅（env(safe-area-inset-*) の値） */
  safe?: SafeArea;
}

/** 操作欄の組み方。row = 1 段 / stack = 帯と操作の 2 段 / mini = 帯を出さない 1 段（背の低い画面） */
export type BarKind = 'row' | 'stack' | 'mini';
/** 視点の出し方。segment = 3 つ並べる / cycle = 押すたびに次へ / icon = cycle の絵だけ */
export type ViewControlKind = 'segment' | 'cycle' | 'icon';

export interface HudLayout {
  /** 設定の出し方。column = 右の列 / sheet = 下からのシート */
  settings: 'column' | 'sheet';
  /** 列なら幅、シートなら高さ（safe-area を含む） */
  settingsSize: number;
  bar: BarKind;
  /** 操作欄の高さ（safe-area の下端を含む） */
  barHeight: number;
  view: ViewControlKind;
  /** 設定のボタンに文字を添えるか */
  settingsText: boolean;
  /** 音の入・切を操作欄にも置くか。置けない幅では、設定の中だけにある */
  music: boolean;
  /** 演目の一覧を並べる列の数 */
  actColumns: 2 | 3;
  /** 機体を送る操作の置き場。menu = 上のメニューの右端 / bar = 操作欄の上 */
  droneStrip: 'menu' | 'bar';
  /** メニューと操作欄の文字の下に敷く暗がりが、舞台の側へ消えていく長さ */
  fade: number;
  /** 舞台の中心をずらす量。部品で隠れる右と下の幅 */
  stageInset: { right: number; bottom: number };
  /** 小窓を置ける範囲 */
  pips: PipArea;
}

/** 上のメニューの高さ（px）。tokens.css の --nav-h と同じ */
export const MENU_H = 56;

/** 1 段の操作欄の高さ（px）。演目名の行と帯（押せる範囲 44）が入る */
const BAR_ROW_H = 80;
/** 2 段の操作欄の高さ（px）。帯の段 64 ＋ 操作の段 52 ＋ 余白 */
const BAR_STACK_H = 132;
/** 帯を出さない操作欄の高さ（px） */
const BAR_MINI_H = 64;
/** 操作欄が占めてよい割合。舞台の下 3 割を超えない */
export const BAR_MAX_RATIO = 0.3;

/**
 * 1 段に組める幅の下限（px）。帯に 9 演目 × 32px ＋ すき間 16px = 304px が要り、
 * 再生 152 ＋ 右の操作（視点は絵だけ）140 ＋ すき間 40 ＋ 左右の余白 36 を足すと 672px になる
 */
const ROW_MIN_W = 680;
/** 視点を文字つきのボタンで出せる幅の下限（px）。上の計算より、右の操作が 54px 広い */
const VIEW_CYCLE_MIN_W = 740;
/** 音の入・切を置ける幅の下限（px）。上の計算に、ボタン 44 とすき間 4 を足しても帯に 304px が残る */
const MUSIC_MIN_W = 780;
/** 視点を 3 つ並べて出せる幅の下限（px）。右の操作が 332 になっても、帯に演目名が並ぶ 480px を残せる広さ */
const VIEW_SEGMENT_MIN_W = 1040;
/** 設定のボタンに文字を添える幅の下限（px）。右の操作は 370 になる。決め方は上と同じ */
const SETTINGS_TEXT_MIN_W = 1100;
/** 2 段のとき、視点を文字つきで出せる幅の下限（px）。再生と右の操作を並べて 370px 使う */
const STACK_VIEW_TEXT_MIN_W = 372;
/**
 * 演目の一覧を 3 列にできる幅の下限（px）。1 列に、番号・4 文字の名前・始まる時刻で 135px、
 * 左右の余白と枠に 38px 使う
 */
const ACT_LIST_WIDE_MIN_W = 450;
/** 機体を送る操作を上のメニューの右に置ける幅の下限（px）。メニュー約 490 ＋ 操作約 380 */
const STRIP_IN_MENU_MIN_W = 880;

/** この幅を超える画面では設定を右の列にする（px） */
const COLUMN_MIN_W = 860;
/** 横向きの携帯：背がこれより低く、幅が LOW_COLUMN_MIN_W 以上なら列にする（半分のシートでは狭すぎるため） */
const LOW_H = 500;
const LOW_COLUMN_MIN_W = 640;
/** 設定の列の幅（px） */
const COLUMN_W = 340;
const COLUMN_W_LOW = 320;
/** シートの高さ。画面の半分まで、かつ上限（px） */
const SHEET_RATIO = 0.5;
const SHEET_MAX_H = 480;

/** 暗がりが消えていく長さ（px、見た目）。背の低い画面では、画面の高さの 11% まで短くして舞台を残す */
const FADE_MAX = 64;
const FADE_RATIO = 0.11;
/** 操作欄の上で小窓を止める所。暗がりの長さのうち、映像への影が目立たなくなるまでの割合（濃さ 0.14 以下） */
const FADE_CLEAR = 0.72;

/** 小窓と、まわりの部品とのすき間（px） */
const PIP_GAP = 12;
const PIP_SIDE = 16;
/** 機体を送る操作の高さ（px）と、操作欄とのすき間 */
const STRIP_H = 44;
const STRIP_GAP = 10;
/** 縦 1 列に並べる小窓は、舞台の右側（この割合より右）だけに置く */
const PIP_COLUMN_FROM = 0.5;

function pickBar(usableW: number, height: number, safeBottom: number): BarKind {
  if (usableW >= ROW_MIN_W) return 'row';
  return BAR_STACK_H + safeBottom <= height * BAR_MAX_RATIO ? 'stack' : 'mini';
}

function pickView(bar: BarKind, usableW: number): ViewControlKind {
  if (bar === 'mini') return 'icon';
  if (bar === 'stack') return usableW >= STACK_VIEW_TEXT_MIN_W ? 'cycle' : 'icon';
  if (usableW >= VIEW_SEGMENT_MIN_W) return 'segment';
  return usableW >= VIEW_CYCLE_MIN_W ? 'cycle' : 'icon';
}

const BAR_H: Record<BarKind, number> = { row: BAR_ROW_H, stack: BAR_STACK_H, mini: BAR_MINI_H };

export function hudLayout({
  width,
  height,
  settingsOpen,
  safe = NO_SAFE_AREA,
}: HudLayoutInput): HudLayout {
  const low = height < LOW_H;
  const settings = width > COLUMN_MIN_W || (low && width >= LOW_COLUMN_MIN_W) ? 'column' : 'sheet';
  const settingsSize =
    settings === 'column'
      ? (low ? COLUMN_W_LOW : COLUMN_W) + safe.right
      : Math.min(Math.floor(height * SHEET_RATIO), SHEET_MAX_H);
  const columnOpen = settingsOpen && settings === 'column';
  const sheetOpen = settingsOpen && settings === 'sheet';

  const stageW = columnOpen ? width - settingsSize : width;
  const usableW = stageW - safe.left - (columnOpen ? 0 : safe.right);
  const bar = pickBar(usableW, height, safe.bottom);
  const barHeight = BAR_H[bar] + safe.bottom;
  const droneStrip = usableW >= STRIP_IN_MENU_MIN_W ? 'menu' : 'bar';

  const fade = Math.round(Math.min(FADE_MAX, height * FADE_RATIO));

  // シートを開いている間は操作欄を引っ込めるので、下で隠れるのはシートの高さだけ
  const bottomUi = sheetOpen ? settingsSize : barHeight;
  // 小窓は、機体を送る操作の列（視点を変えても小窓が動かないよう、いつも空けておく）と暗がりを避ける
  const strip = STRIP_H + STRIP_GAP + PIP_GAP;
  const veil = Math.max(PIP_GAP, Math.round(fade * FADE_CLEAR));
  const pipGap = sheetOpen ? PIP_GAP : droneStrip === 'bar' ? strip : veil;
  const flow = stageW > height ? 'column' : 'row';
  const sideRight = columnOpen ? PIP_SIDE : PIP_SIDE + safe.right;
  const pipTop = safe.top + MENU_H + PIP_GAP;
  const pipBottom = height - bottomUi - pipGap;
  // 右に縦に並べるときは、上のメニューの暗がりも避ける（メニューの下端から fade の長さで、濃さ 0.14 以下になる）。
  // 避けるために小窓を小さくはしない。4 つを上限の大きさで並べても余る高さの分だけ下げる
  const spare = flow === 'column' ? pipBottom - pipTop - FULL_COLUMN_H : 0;
  const pipDrop = Math.min(Math.max(0, spare), Math.max(0, fade - PIP_GAP));
  return {
    settings,
    settingsSize,
    bar,
    barHeight,
    view: pickView(bar, usableW),
    settingsText: usableW >= SETTINGS_TEXT_MIN_W,
    music: usableW >= MUSIC_MIN_W,
    actColumns: usableW >= ACT_LIST_WIDE_MIN_W ? 3 : 2,
    droneStrip,
    fade,
    stageInset: { right: columnOpen ? settingsSize : 0, bottom: bottomUi },
    pips: {
      flow,
      left:
        flow === 'column'
          ? Math.max(safe.left + PIP_SIDE, Math.round(stageW * PIP_COLUMN_FROM))
          : safe.left + PIP_GAP,
      right: stageW - (flow === 'column' ? sideRight : sideRight - PIP_SIDE + PIP_GAP),
      top: pipTop + pipDrop,
      bottom: pipBottom,
    },
  };
}

/** 短い知らせの置き場。edge の端から offset だけ離し、右の right を除いた幅の中央に出す（px） */
export interface ToastPlace {
  edge: 'top' | 'bottom';
  offset: number;
  right: number;
}

/** 知らせと、まわりの部品とのすき間（px） */
const TOAST_GAP = 12;

/**
 * 短い知らせを、操作の部品にも小窓にも重ならない所へ置く。小窓が下に並ぶ縦長の画面では上のメニューの下、
 * 小窓が右に並ぶ横長の画面では操作欄の上で、小窓の左側。
 */
export function toastPlace({
  layout,
  width,
  droneView,
  pips,
  safe = NO_SAFE_AREA,
}: {
  layout: HudLayout;
  width: number;
  /** 機体目線か（機体を送る操作が、操作欄の上に出ていることがある） */
  droneView: boolean;
  pips: readonly PipRect[];
  safe?: SafeArea;
}): ToastPlace {
  const { stageInset } = layout;
  if (layout.pips.flow === 'row') {
    return { edge: 'top', offset: safe.top + MENU_H + TOAST_GAP, right: stageInset.right };
  }
  const strip = droneView && layout.droneStrip === 'bar' ? STRIP_H + STRIP_GAP : 0;
  return {
    edge: 'bottom',
    offset: stageInset.bottom + strip + TOAST_GAP,
    right: pips.length > 0 ? width - Math.min(...pips.map((r) => r.x)) : stageInset.right,
  };
}
