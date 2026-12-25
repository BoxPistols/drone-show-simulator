/**
 * 明暗の切り替えの中身（React に依存しない）。
 *
 * - 選べるのは「端末に合わせる・明るい・暗い」。初期値は端末に合わせる
 * - 結果は <html data-theme> に書く。色は styles/tokens.css がこの属性で切り替える
 * - 観賞ページは夜景の舞台なので、選択に関わらず暗く表示する（stage）。選択そのものは変えない
 *
 * 最初の描画より前の 1 回だけは public/theme.js が同じ規則で付ける。
 */
export type Theme = 'light' | 'dark';
export type ThemeChoice = Theme | 'system';

export const THEME_KEY = 'astra-flock-theme';

/** ブラウザーの枠（アドレス欄など）に渡す色。light と dark は上のメニューの面（--surface）、stage は観賞ページの空の上端と同じ値 */
export const BAR_COLOR = { light: '#ffffff', dark: '#282a2b', stage: '#02030a' } as const;

const DARK_QUERY = '(prefers-color-scheme: dark)';

export interface ThemeSnapshot {
  readonly choice: ThemeChoice;
  /** いま画面に出ている明暗 */
  readonly theme: Theme;
}

export interface ThemeStore {
  get: () => ThemeSnapshot;
  subscribe: (listener: () => void) => () => void;
  setChoice: (choice: ThemeChoice) => void;
  /** 観賞ページを開いている間だけ true */
  setStage: (on: boolean) => void;
}

export function toThemeChoice(saved: string | null): ThemeChoice {
  return saved === 'light' || saved === 'dark' ? saved : 'system';
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean, stage: boolean): Theme {
  if (stage) return 'dark';
  if (choice === 'system') return prefersDark ? 'dark' : 'light';
  return choice;
}

function readChoice(win: Window): ThemeChoice {
  try {
    return toThemeChoice(win.localStorage.getItem(THEME_KEY));
  } catch {
    return 'system';
  }
}

export function createThemeStore(win: Window): ThemeStore {
  const root = win.document.documentElement;
  const query = win.matchMedia(DARK_QUERY);
  const listeners = new Set<() => void>();
  let choice = readChoice(win);
  let stage = root.hasAttribute('data-stage');
  let snapshot: ThemeSnapshot = {
    choice,
    theme: resolveTheme(choice, query.matches, stage),
  };

  const apply = () => {
    const theme = resolveTheme(choice, query.matches, stage);
    root.setAttribute('data-theme', theme);
    root.toggleAttribute('data-stage', stage);
    win.document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', stage ? BAR_COLOR.stage : BAR_COLOR[theme]);
    if (snapshot.choice === choice && snapshot.theme === theme) return;
    snapshot = { choice, theme };
    listeners.forEach((l) => l());
  };

  // ふつうは public/theme.js が付けた値と同じ。それが読み込めなかったときも、ここで正しい明暗になる
  apply();

  // 端末の明暗が変わったとき（夕方の自動切り替えなど）と、別のタブで選び直したとき
  query.addEventListener('change', apply);
  win.addEventListener('storage', (e) => {
    if (e.key !== THEME_KEY && e.key !== null) return;
    choice = readChoice(win);
    apply();
  });

  return {
    get: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setChoice: (next) => {
      choice = next;
      try {
        if (next === 'system') win.localStorage.removeItem(THEME_KEY);
        else win.localStorage.setItem(THEME_KEY, next);
      } catch {
        /* 保存できない設定でも、今の表示だけは切り替える */
      }
      apply();
    },
    setStage: (on) => {
      stage = on;
      apply();
    },
  };
}
