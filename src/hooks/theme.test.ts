import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BAR_COLOR,
  createThemeStore,
  resolveTheme,
  THEME_KEY,
  toThemeChoice,
  type ThemeChoice,
} from './theme';

const root = document.documentElement;

/** 端末の明暗を変えられる matchMedia の代わり */
function fakeWindow(prefersDark: boolean) {
  const onChange: (() => void)[] = [];
  const onStorage: ((e: { key: string | null }) => void)[] = [];
  const query = {
    matches: prefersDark,
    addEventListener: (_: string, fn: () => void) => onChange.push(fn),
  };
  const win = {
    document,
    localStorage: window.localStorage,
    matchMedia: () => query,
    addEventListener: (_: string, fn: (e: { key: string | null }) => void) => onStorage.push(fn),
  } as unknown as Window;
  return {
    win,
    setPrefersDark: (v: boolean) => {
      query.matches = v;
      onChange.forEach((fn) => fn());
    },
    fireStorage: (key: string | null) => onStorage.forEach((fn) => fn({ key })),
  };
}

function barColor(): string | null {
  return document.querySelector('meta[name="theme-color"]')?.getAttribute('content') ?? null;
}

beforeEach(() => {
  root.removeAttribute('data-theme');
  root.removeAttribute('data-stage');
  document.head.innerHTML = '<meta name="theme-color" content="">';
});

describe('resolveTheme', () => {
  it('端末に合わせるときだけ端末の設定に従う', () => {
    expect(resolveTheme('system', true, false)).toBe('dark');
    expect(resolveTheme('system', false, false)).toBe('light');
    expect(resolveTheme('light', true, false)).toBe('light');
    expect(resolveTheme('dark', false, false)).toBe('dark');
  });

  it('観賞ページ（stage）では選択に関わらず暗くする', () => {
    expect(resolveTheme('light', false, true)).toBe('dark');
  });

  it('保存された値が読めないときは端末に合わせる', () => {
    expect(toThemeChoice(null)).toBe('system');
    expect(toThemeChoice('"light"')).toBe('system');
    expect(toThemeChoice('light')).toBe('light');
  });
});

describe('createThemeStore', () => {
  it('theme.js が読み込めなかったときも、作った時点で正しい明暗を付ける', () => {
    root.setAttribute('data-theme', 'dark'); // index.html に書いてある値
    createThemeStore(fakeWindow(false).win);
    expect(root).toHaveAttribute('data-theme', 'light');
    expect(barColor()).toBe(BAR_COLOR.light);
  });

  it('選んだ明暗を <html> と theme-color に反映し、保存する', () => {
    const { win } = fakeWindow(true);
    const store = createThemeStore(win);
    const listener = vi.fn();
    store.subscribe(listener);

    store.setChoice('light');
    expect(root).toHaveAttribute('data-theme', 'light');
    expect(barColor()).toBe(BAR_COLOR.light);
    expect(window.localStorage.getItem(THEME_KEY)).toBe('light');
    expect(store.get()).toEqual({ choice: 'light', theme: 'light' });
    expect(listener).toHaveBeenCalledTimes(1);

    store.setChoice('system');
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem(THEME_KEY)).toBeNull();
  });

  it('端末の明暗が変わったら、合わせる設定のときだけ追従する', () => {
    const { win, setPrefersDark } = fakeWindow(false);
    const store = createThemeStore(win);
    setPrefersDark(true);
    expect(store.get().theme).toBe('dark');
    store.setChoice('dark');
    setPrefersDark(false);
    expect(store.get().theme).toBe('dark');
  });

  it('別のタブで選び直した値に追従する', () => {
    const { win, fireStorage } = fakeWindow(false);
    const store = createThemeStore(win);
    window.localStorage.setItem(THEME_KEY, 'dark');
    fireStorage('ほかのキー');
    expect(store.get().theme).toBe('light');
    fireStorage(THEME_KEY);
    expect(store.get().theme).toBe('dark');
  });

  it('観賞ページの間だけ暗くし、離れたら選んだ明暗に戻す', () => {
    const { win } = fakeWindow(false);
    const store = createThemeStore(win);
    store.setChoice('light');
    store.setStage(true);
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(root).toHaveAttribute('data-stage');
    expect(barColor()).toBe(BAR_COLOR.stage);
    store.setStage(false);
    expect(root).toHaveAttribute('data-theme', 'light');
    expect(root).not.toHaveAttribute('data-stage');
    expect(store.get().choice).toBe('light');
  });

  it('保存できない設定でも、今の表示は切り替わる', () => {
    const { win } = fakeWindow(false);
    const store = createThemeStore(win);
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    store.setChoice('dark');
    expect(root).toHaveAttribute('data-theme', 'dark');
    spy.mockRestore();
  });
});

describe('public/theme.js（最初の描画より前に読むファイル）', () => {
  const source = readFileSync('public/theme.js', 'utf8');

  const cases = (['light', 'dark', 'system'] as ThemeChoice[]).flatMap((choice) =>
    [true, false].flatMap((prefersDark) =>
      ['/', '/fleet'].map((pathname) => ({ choice, prefersDark, pathname }))
    )
  );

  it.each(cases)('theme.ts と同じ結果になる: %o', ({ choice, prefersDark, pathname }) => {
    const saved = choice === 'system' ? null : choice;
    const fake = {
      location: { pathname },
      localStorage: { getItem: (k: string) => (k === THEME_KEY ? saved : null) },
      matchMedia: () => ({ matches: prefersDark }),
    };
    // 本番と同じ中身を、差し替えた window で実行する
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call
    new Function('window', source)(fake);

    const stage = pathname === '/';
    const theme = resolveTheme(choice, prefersDark, stage);
    expect(root.getAttribute('data-theme')).toBe(theme);
    expect(root.hasAttribute('data-stage')).toBe(stage);
    expect(barColor()).toBe(stage ? BAR_COLOR.stage : BAR_COLOR[theme]);
  });
});
