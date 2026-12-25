import { isImeKey } from '~/hooks/ime';

/**
 * 観賞ページのショートカットの割り当て。どのキーで何をするかと、
 * 「フォーカスのある部品に渡すキー」の判断だけを持つ（実行は ShowPage）。
 */
export type ShortcutCommand =
  | 'play'
  | 'prevAct'
  | 'nextAct'
  | 'faster'
  | 'slower'
  | 'view'
  | 'otherDrone'
  | 'prevDrone'
  | 'nextDrone'
  | 'music'
  | 'settings'
  | 'fullscreen'
  | 'saveImage'
  | 'hud'
  | 'help'
  | 'escape'
  /** その番号の演目へ（0 始まり） */
  | { act: number };

export interface ShortcutEvent {
  key: string;
  code?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  repeat: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
  keyCode?: number;
  target: EventTarget | null;
}

const COMMANDS: Readonly<Record<string, ShortcutCommand>> = {
  ' ': 'play',
  ArrowLeft: 'prevAct',
  ArrowRight: 'nextAct',
  '+': 'faster',
  '=': 'faster',
  '-': 'slower',
  _: 'slower',
  c: 'view',
  v: 'otherDrone',
  '[': 'prevDrone',
  ']': 'nextDrone',
  m: 'music',
  t: 'settings',
  f: 'fullscreen',
  s: 'saveImage',
  h: 'hud',
  '?': 'help',
  '/': 'help',
  Escape: 'escape',
};

/** 押し続けたときに繰り返してよいもの。ほかは 1 回だけ（開閉が点滅しないように） */
const REPEATABLE = new Set<ShortcutCommand>([
  'prevAct',
  'nextAct',
  'faster',
  'slower',
  'prevDrone',
  'nextDrone',
]);

/** ボタンやリンク、スイッチが自分で使うキー */
const PRESS_KEYS = new Set([' ', 'Enter']);
/** ラジオやスライダー、メニューの項目は、矢印なども自分で使う */
const MOVE_KEYS = new Set([
  ...PRESS_KEYS,
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
]);

/** 文字を打つ欄ではない input の種類 */
const NON_TEXT_INPUTS = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

const MOVE_SELECTOR = [
  'input[type="radio"]',
  'input[type="range"]',
  'audio',
  'video',
  '[role="radio"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="option"]',
  '[role="tab"]',
  '[role^="menuitem"]',
].join(',');
const PRESS_SELECTOR = [
  'a[href]',
  'button',
  'input',
  'summary',
  '[role="button"]',
  '[role="link"]',
  '[role="switch"]',
  '[role="checkbox"]',
].join(',');

/**
 * フォーカスのある物の種類。text = 文字を打つ欄（と選択欄）/ move = 矢印も使う部品 /
 * press = 押すだけの部品 / none = それ以外
 */
export function focusKind(target: EventTarget | null): 'text' | 'move' | 'press' | 'none' {
  if (!(target instanceof Element)) return 'none';
  if (target instanceof HTMLInputElement && !NON_TEXT_INPUTS.has(target.type)) return 'text';
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  ) {
    return 'text';
  }
  if (target.closest(MOVE_SELECTOR)) return 'move';
  return target.closest(PRESS_SELECTOR) ? 'press' : 'none';
}

/** 部品が自分で使うことのあるキーか */
export function isWidgetKey(key: string): boolean {
  return MOVE_KEYS.has(key);
}

/**
 * キーの名前を揃える。大文字と全角は半角の小文字に、かな入力のまま押したキーは盤面の位置（code）から読む。
 */
export function normalizeKey(e: Pick<ShortcutEvent, 'key' | 'code'>): string {
  if (e.key.length !== 1) return e.key;
  const key = e.key.normalize('NFKC').toLowerCase();
  if (key >= ' ' && key <= '~') return key;
  const m = /^(?:Key([A-Z])|(?:Digit|Numpad)([0-9]))$/.exec(e.code ?? '');
  return m ? (m[1] ?? m[2] ?? key).toLowerCase() : key;
}

/**
 * このキーで行う操作。何もしないなら null。
 * @param softFocus マウスや指で押したために付いただけのフォーカスか。枠が見えず、利用者は舞台を操作している
 *   つもりなので、Space や矢印を部品に取られないよう、フォーカスが無いものとして扱う
 * @param actCount 演目の数（数字キーの範囲）
 */
export function shortcutFor(
  e: ShortcutEvent,
  { softFocus, actCount }: { softFocus: boolean; actCount: number }
): ShortcutCommand | null {
  if (e.defaultPrevented || isImeKey(e)) return null;
  if (e.metaKey || e.ctrlKey || e.altKey) return null;
  const key = normalizeKey(e);
  const kind = focusKind(e.target);
  // 入力欄では、閉じるための Esc だけを受ける
  if (kind === 'text' && key !== 'Escape') return null;
  if (!softFocus) {
    if (kind === 'move' && MOVE_KEYS.has(key)) return null;
    if (kind === 'press' && PRESS_KEYS.has(key)) return null;
  }
  const command =
    COMMANDS[key] ??
    (/^[1-9]$/.test(key) && Number(key) <= actCount ? { act: Number(key) - 1 } : null);
  if (command === null) return null;
  if (e.repeat && !(typeof command === 'string' && REPEATABLE.has(command))) return null;
  return command;
}
