import { afterEach, describe, expect, it } from 'vitest';
import { focusKind, normalizeKey, type ShortcutEvent, shortcutFor } from './shortcuts';

function el(html: string): Element {
  document.body.innerHTML = html;
  return document.body.firstElementChild!;
}
afterEach(() => {
  document.body.innerHTML = '';
});

const press = (
  key: string,
  over: Partial<ShortcutEvent> = {},
  opts: Partial<Parameters<typeof shortcutFor>[1]> = {}
) =>
  shortcutFor(
    {
      key,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      repeat: false,
      defaultPrevented: false,
      target: document.body,
      ...over,
    },
    { softFocus: false, actCount: 9, ...opts }
  );

describe('shortcutFor', () => {
  it('maps keys on the page itself', () => {
    expect(press(' ')).toBe('play');
    expect(press('ArrowRight')).toBe('nextAct');
    expect(press('h')).toBe('hud');
    expect(press('T')).toBe('settings');
    expect(press('?')).toBe('help');
    expect(press('5')).toEqual({ act: 4 });
    expect(press('x')).toBeNull();
    expect(press('0')).toBeNull();
  });

  it('ignores digits beyond the number of acts', () => {
    expect(press('7', {}, { actCount: 6 })).toBeNull();
  });

  it.each([
    '<button>次の演目 (→)</button>',
    '<a href="/fleet">機体</a>',
    '<button role="switch" aria-checked="false">残像</button>',
    '<input type="checkbox" />',
  ])('leaves only Space and Enter to a focused button or link: %s', (html) => {
    const target = el(html);
    expect(focusKind(target)).toBe('press');
    expect(press(' ', { target })).toBeNull();
    expect(press('Enter', { target })).toBeNull();
    // 名前に「(→)」と書いてあるボタンの上でも、→ が効く
    expect(press('ArrowRight', { target })).toBe('nextAct');
    expect(press('ArrowLeft', { target })).toBe('prevAct');
    expect(press('m', { target })).toBe('music');
  });

  it.each([
    '<input type="radio" />',
    '<input type="range" />',
    '<button role="menuitemradio" aria-checked="true">熊</button>',
    '<button role="tab">一覧</button>',
  ])('leaves Space and the arrows to a focused part that moves with them: %s', (html) => {
    const target = el(html);
    expect(focusKind(target)).toBe('move');
    for (const key of [' ', 'Enter', 'ArrowLeft', 'ArrowRight']) {
      expect(press(key, { target })).toBeNull();
    }
    // 1 文字のショートカットは、部品にフォーカスがあっても使える
    expect(press('m', { target })).toBe('music');
  });

  it('does not let a focus that only came from a mouse press swallow Space', () => {
    const target = el('<button>設定</button>');
    expect(press(' ', { target }, { softFocus: true })).toBe('play');
    expect(press('ArrowRight', { target }, { softFocus: true })).toBe('nextAct');
  });

  it.each(['<input type="text" />', '<textarea></textarea>', '<select></select>'])(
    'keeps single-letter shortcuts out of a text field: %s',
    (html) => {
      const target = el(html);
      for (const key of ['s', ' ', '1', '?', 'ArrowLeft'])
        expect(press(key, { target })).toBeNull();
      expect(press('Escape', { target })).toBe('escape');
    }
  );

  it('ignores keys used by the Japanese input method', () => {
    const target = el('<input type="text" />');
    expect(press('Escape', { target, isComposing: true })).toBeNull();
    expect(press('Enter', { target, keyCode: 229 })).toBeNull();
    expect(press(' ', { keyCode: 229 })).toBeNull();
  });

  it('ignores browser shortcuts and events another part has already handled', () => {
    expect(press('s', { metaKey: true })).toBeNull();
    expect(press('f', { ctrlKey: true })).toBeNull();
    expect(press('Escape', { defaultPrevented: true })).toBeNull();
  });

  it('repeats only steps, not toggles, while a key is held down', () => {
    expect(press(' ', { repeat: true })).toBeNull();
    expect(press('t', { repeat: true })).toBeNull();
    expect(press('3', { repeat: true })).toBeNull();
    expect(press(']', { repeat: true })).toBe('nextDrone');
  });
});

describe('normalizeKey', () => {
  it('reads full-width letters and kana layouts by the key that was pressed', () => {
    expect(normalizeKey({ key: 'Ｔ' })).toBe('t');
    expect(normalizeKey({ key: 'か', code: 'KeyT' })).toBe('t');
    expect(normalizeKey({ key: 'ぬ', code: 'Digit1' })).toBe('1');
    expect(normalizeKey({ key: '　', code: 'Space' })).toBe(' ');
    expect(normalizeKey({ key: 'ArrowLeft' })).toBe('ArrowLeft');
  });
});
