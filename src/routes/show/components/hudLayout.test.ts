import { describe, expect, it } from 'vitest';
import { maxPipsFor, pipLayout, type PipRect } from '../pip';
import {
  BAR_MAX_RATIO,
  type HudLayout,
  hudLayout,
  type HudLayoutInput,
  MENU_H,
  toastPlace,
} from './hudLayout';

const layout = (width: number, height: number, over: Partial<HudLayoutInput> = {}) =>
  hudLayout({ width, height, settingsOpen: false, ...over });

/** 実機の代表的な大きさ。横向きは左右に切り欠きぶんの余白が付く */
const SCREENS: ReadonlyArray<readonly [string, HudLayoutInput]> = [
  ['1440x900', { width: 1440, height: 900, settingsOpen: false }],
  ['1280x720', { width: 1280, height: 720, settingsOpen: false }],
  ['1024x768', { width: 1024, height: 768, settingsOpen: false }],
  ['820x1180', { width: 820, height: 1180, settingsOpen: false }],
  [
    '390x844',
    {
      width: 390,
      height: 844,
      settingsOpen: false,
      safe: { top: 47, right: 0, bottom: 34, left: 0 },
    },
  ],
  ['375x667', { width: 375, height: 667, settingsOpen: false }],
  [
    '844x390',
    {
      width: 844,
      height: 390,
      settingsOpen: false,
      safe: { top: 0, right: 47, bottom: 21, left: 47 },
    },
  ],
  ['320x568', { width: 320, height: 568, settingsOpen: false }],
];

/** 1 段のとき、演目の帯に残る幅（px）。部品の実寸は、再生 152、すき間 20 × 2、左右の余白 36 */
function stripWidth(l: HudLayout, width: number): number {
  // 右の操作：視点（絵だけ 44・文字つき 98・3 つ並べて 188）＋設定と全画面 96。音のボタンは 48、設定の文字は 38
  const view = { icon: 44, cycle: 98, segment: 188 }[l.view];
  const others = view + 96 + (l.music ? 48 : 0) + (l.settingsText ? 38 : 0);
  return width - 36 - 40 - 152 - others;
}

describe('hudLayout', () => {
  it.each(SCREENS)('keeps the control bar within 30%% of the screen (%s)', (_, input) => {
    for (const settingsOpen of [false, true]) {
      const l = hudLayout({ ...input, settingsOpen });
      expect(l.barHeight).toBeLessThanOrEqual(input.height * BAR_MAX_RATIO);
    }
  });

  it('leaves the programme strip room for nine 32px targets in one row', () => {
    for (let width = 600; width <= 1100; width += 10) {
      const l = layout(width, 900);
      if (l.bar !== 'row') continue;
      expect(stripWidth(l, width)).toBeGreaterThanOrEqual(9 * 32 + 8 * 2);
    }
  });

  it('never squeezes the act names out of the strip to fit a wider button', () => {
    // 演目名が並ぶのは 480px から（show.css の @container）。そこに届いた後は、広げても割り込まない
    const named = (width: number) => stripWidth(layout(width, 900), width) >= 480;
    const from = [...Array(200).keys()].map((i) => 700 + i * 10).find(named)!;
    expect(from).toBeLessThanOrEqual(1024);
    for (let width = from; width <= 1920; width += 10)
      expect(named(width), String(width)).toBe(true);
  });

  it('uses one row on wide screens and at most two on phones', () => {
    expect(layout(1440, 900).bar).toBe('row');
    expect(layout(844, 390).bar).toBe('row');
    expect(layout(390, 844).bar).toBe('stack');
    // 背の低い画面で 2 段が 3 割を超えるなら、帯を省いて 1 段にする
    expect(layout(568, 320).bar).toBe('mini');
  });

  it('shows the three views side by side only when there is room', () => {
    expect(layout(1280, 720).view).toBe('segment');
    expect(layout(1024, 768).view).toBe('cycle');
    expect(layout(820, 1180).view).toBe('cycle');
    expect(layout(700, 1000).view).toBe('icon');
    expect(layout(375, 667).view).toBe('cycle');
    expect(layout(360, 640).view).toBe('icon');
  });

  it('puts the music switch in the bar only where the strip keeps its room', () => {
    expect(layout(1440, 900).music).toBe(true);
    expect(layout(820, 1180).music).toBe(true);
    expect(layout(720, 1000).music).toBe(false);
    expect(layout(390, 844).music).toBe(false);
  });

  it('lists the acts in columns that fit the screen, without scrolling', () => {
    for (const [name, input] of SCREENS) {
      for (const settingsOpen of [false, true]) {
        const l = hudLayout({ ...input, settingsOpen });
        // 下からのシートを開いている間は操作欄ごと引っ込むので、一覧も開けない
        if (settingsOpen && l.settings === 'sheet') continue;
        // 1 つに要る幅は、番号・4 文字の名前・始まる時刻と、左右の余白で 135px（show.css の .act-list）
        const width = input.width - l.stageInset.right - 24 - 14;
        expect(width / l.actColumns, name).toBeGreaterThanOrEqual(135);
        const rows = Math.ceil(9 / l.actColumns);
        const room = input.height - l.barHeight - MENU_H - (input.safe?.top ?? 0) - 14;
        expect(rows * 44 + 14, name).toBeLessThanOrEqual(room);
      }
    }
  });

  it('writes a word on the settings button only when the act names still fit beside it', () => {
    expect(layout(1440, 900).settingsText).toBe(true);
    expect(layout(1024, 768).settingsText).toBe(false);
  });

  it('opens settings as a right column on desktops and shifts the stage by its width', () => {
    const closed = layout(1440, 900);
    expect(closed.settings).toBe('column');
    expect(closed.stageInset).toEqual({ right: 0, bottom: closed.barHeight });
    const open = layout(1440, 900, { settingsOpen: true });
    expect(open.stageInset).toEqual({ right: open.settingsSize, bottom: open.barHeight });
  });

  it('opens settings as a sheet of at most half the height on phones', () => {
    const open = layout(390, 844, { settingsOpen: true });
    expect(open.settings).toBe('sheet');
    expect(open.settingsSize).toBeLessThanOrEqual(844 / 2);
    // 操作欄はシートの下に隠れるので、二重に数えない
    expect(open.stageInset).toEqual({ right: 0, bottom: open.settingsSize });
  });

  it('uses a column on a phone held sideways, where half the height would be too small', () => {
    const open = layout(844, 390, { settingsOpen: true });
    expect(open.settings).toBe('column');
    expect(open.stageInset.right).toBeLessThan(844 / 2);
  });

  it('puts the drone controls in the menu row only when they fit beside the links', () => {
    expect(layout(1280, 720).droneStrip).toBe('menu');
    expect(layout(1024, 768, { settingsOpen: true }).droneStrip).toBe('bar');
    expect(layout(390, 844).droneStrip).toBe('bar');
  });

  it('keeps the PiP area clear of the menu, the bar and the settings', () => {
    for (const [, input] of SCREENS) {
      for (const settingsOpen of [false, true]) {
        const l = hudLayout({ ...input, settingsOpen });
        expect(l.pips.top).toBeGreaterThan(MENU_H + (input.safe?.top ?? 0));
        expect(l.pips.bottom).toBeLessThan(input.height - l.stageInset.bottom);
        expect(l.pips.right).toBeLessThan(input.width - l.stageInset.right);
        expect(l.pips.left).toBeLessThan(l.pips.right);
      }
    }
  });

  it('keeps PiPs out of the veil that fades upwards from the bar', () => {
    for (const [, input] of SCREENS) {
      const l = hudLayout(input);
      expect(l.fade).toBeLessThanOrEqual(input.height * 0.11 + 0.5);
      expect(input.height - l.barHeight - l.pips.bottom).toBeGreaterThanOrEqual(l.fade * 0.7);
    }
  });

  it('starts the PiP column below the veil of the menu, but never shrinks a PiP for it', () => {
    const tallest = (l: HudLayout) => pipLayout({ count: 4, area: l.pips })[0]?.h;
    const roomy = layout(1440, 900);
    expect(roomy.pips.top).toBe(MENU_H + roomy.fade);
    expect(tallest(roomy)).toBe(135);
    // 高さの足りない画面では、暗がりに重なっても、小窓を小さくしない
    const low = layout(1280, 720);
    expect(low.pips.top).toBe(MENU_H + 12);
    // 途中の高さでは、余った分だけ下げる
    for (let height = 740; height <= 860; height += 4) {
      const l = layout(1280, height);
      expect(l.pips.top).toBeGreaterThanOrEqual(MENU_H + 12);
      expect(l.pips.top).toBeLessThanOrEqual(MENU_H + l.fade);
      if (l.pips.top > MENU_H + 12) expect(tallest(l), `高さ ${height}`).toBe(135);
    }
    // 縦長の画面では、小窓は操作欄の上に横へ並ぶので変えない
    expect(layout(390, 844).pips.top).toBe(MENU_H + 12);
  });
});

describe('toastPlace', () => {
  /** 2 行になった知らせの高さ（px）。文字 21 × 2 ＋ 上下の余白 24 ＋ 枠 2 */
  const TOAST_H = 68;
  /** 舞台の幅いっぱいの文でも重ならないことを見るため、使ってよい幅の全部を占める矩形で比べる */
  const toastRect = (input: HudLayoutInput, droneView: boolean) => {
    const l = hudLayout(input);
    const pips = pipLayout({
      count: maxPipsFor({ lite: false, width: input.width }),
      area: l.pips,
    });
    const at = toastPlace({ ...input, layout: l, droneView, pips });
    const y = at.edge === 'top' ? at.offset : input.height - at.offset - TOAST_H;
    return { l, pips, rect: { x: 16, y, w: input.width - at.right - 32, h: TOAST_H } };
  };
  const overlaps = (a: PipRect, b: PipRect) =>
    a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  it('never covers a PiP, the menu, the bar, the drone controls or the settings', () => {
    for (const [name, base] of SCREENS) {
      for (const settingsOpen of [false, true]) {
        for (const droneView of [false, true]) {
          const { l, pips, rect } = toastRect({ ...base, settingsOpen }, droneView);
          expect(pips.length, name).toBeGreaterThan(0);
          for (const pip of pips) expect(overlaps(rect, pip), name).toBe(false);
          expect(rect.y).toBeGreaterThanOrEqual((base.safe?.top ?? 0) + MENU_H);
          const strip = droneView && l.droneStrip === 'bar' && l.pips.flow === 'column' ? 54 : 0;
          expect(rect.y + rect.h).toBeLessThanOrEqual(base.height - l.stageInset.bottom - strip);
          expect(rect.x + rect.w).toBeLessThanOrEqual(base.width - l.stageInset.right);
        }
      }
    }
  });

  it('leaves enough width for a message of two lines at most', () => {
    for (const [name, base] of SCREENS) {
      for (const settingsOpen of [false, true]) {
        // 小窓を足したときの「AS-200 を小窓に追加しました」は、14px で約 200px ＋ 余白と枠 42px。
        // 横向きの携帯で設定と小窓 4 つを同時に開いたときだけ 2 行になる
        expect(toastRect({ ...base, settingsOpen }, true).rect.w, name).toBeGreaterThanOrEqual(200);
      }
    }
  });
});
