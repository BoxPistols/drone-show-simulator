import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '~/components/ui/ToastProvider';
import { MAINT_KEY } from '~/hooks/maintenance';
import { ChoreographyPage } from './ChoreographyPage';
import { draft } from './draft';
import { PRESETS_KEY, PROGRAMME_KEY } from './programme';

const page = (
  <ToastProvider>
    <ChoreographyPage />
  </ToastProvider>
);
/** 開き直す（読み込み直したときと同じく、編集の途中の内容は消えている） */
const openPage = () => {
  cleanup();
  draft.current = null;
  return render(page);
};
const rows = () => document.querySelectorAll('.form-item');
const press = (key: string, init: KeyboardEventInit = {}, target: Element = document.body) =>
  fireEvent.keyDown(target, { key, ...init });
const saved = () => JSON.parse(localStorage.getItem(PROGRAMME_KEY) ?? 'null') as unknown;

// 画面全体を組み立て直して名前で部品を探すので、混んだ機械では既定の 5 秒を超えることがある
vi.setConfig({ testTimeout: 20_000 });

beforeEach(() => localStorage.clear());
afterEach(() => cleanup());

describe('<ChoreographyPage>', () => {
  it('保存した振付を、開き直しても読み戻す', async () => {
    openPage();
    await userEvent.click(screen.getByRole('button', { name: '複製' }));
    expect(rows()).toHaveLength(10);
    expect(screen.getByText('未保存')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'このブラウザに保存' }));
    expect(screen.getByText('保存済み')).toBeInTheDocument();
    expect(saved()).toMatchObject({ schema: 'astra-flock-show/1', meta: { bpm: 120 } });
    openPage();
    expect(rows()).toHaveLength(10);
    expect(screen.getByText('保存済み')).toBeInTheDocument();
  });

  it('壊れた保存では既定の 9 演目に戻し、そう知らせる', () => {
    localStorage.setItem(PROGRAMME_KEY, '{"formations":[{"dur":1}]}');
    openPage();
    expect(rows()).toHaveLength(9);
    expect(screen.getByRole('status')).toHaveTextContent('既定の 9 演目');
    // 別のページから戻ったときは続きから始まるので、同じことを知らせ直さない
    cleanup();
    render(page);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('保存できなかったときは、保存したと言わない', async () => {
    openPage();
    await userEvent.click(screen.getByRole('button', { name: '複製' }));
    // 保存領域がいっぱいのときのように、書き込みだけが失敗する
    const real = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    const full = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    Object.defineProperty(window, 'localStorage', { configurable: true, value: full });
    press('s', { ctrlKey: true });
    Object.defineProperty(window, 'localStorage', real);
    expect(screen.getByRole('status')).toHaveTextContent('保存できませんでした');
    expect(screen.getByText('未保存')).toBeInTheDocument();
  });

  it('プリセットは、ほかのタブで保存した分を消さずに足し引きする', async () => {
    const body = { savedAt: 1, bpm: 120, formations: [{ id: 'bear', dur: 20 }] };
    const store = (presets: object) => localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
    const names = () => Object.keys(JSON.parse(localStorage.getItem(PRESETS_KEY)!) as object);
    openPage();
    store({ 秋: body }); // このページを開いた後に、ほかのタブで保存した
    await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
    await userEvent.click(screen.getByRole('menuitem', { name: /プリセット/ }));
    expect(screen.getByText('秋')).toBeInTheDocument();
    store({ 秋: body, 冬: body });
    await userEvent.type(screen.getByLabelText(/名前を付けて保存/), '春');
    await userEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(names().sort()).toEqual(['冬', '春', '秋']);
    store({ 秋: body, 冬: body, 春: body, 夏: body });
    await userEvent.click(screen.getByRole('button', { name: '秋 を削除' }));
    await userEvent.click(screen.getByRole('button', { name: '秋 を本当に削除' }));
    expect(names().sort()).toEqual(['冬', '夏', '春']);
  });

  it('既定の 9 演目に戻せて、元に戻すで取り消せる', async () => {
    openPage();
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    await userEvent.click(screen.getByRole('button', { name: '削除' }));
    expect(rows()).toHaveLength(7);
    await userEvent.click(screen.getByRole('button', { name: 'ファイル' }));
    await userEvent.click(screen.getByRole('menuitem', { name: '既定の 9 演目に戻す' }));
    expect(rows()).toHaveLength(9);
    press('z', { ctrlKey: true });
    expect(rows()).toHaveLength(7);
  });

  it('⌘Z と ⇧⌘Z で行き来する（Shift を押すと Z は大文字で届く）', async () => {
    openPage();
    press('z', { metaKey: true });
    expect(screen.getByRole('status')).toBeEmptyDOMElement(); // 戻す物が無ければ何も言わない
    await userEvent.click(screen.getByRole('button', { name: '複製' }));
    press('z', { metaKey: true });
    expect(rows()).toHaveLength(9);
    press('Z', { metaKey: true, shiftKey: true });
    expect(rows()).toHaveLength(10);
  });

  it('つまみは続けて動かした分がまとめて 1 回で戻り、文字の欄では働かない', () => {
    openPage();
    const slider = screen.getByRole('slider', { name: '長さ' });
    for (const value of ['50', '60', '70']) fireEvent.change(slider, { target: { value } });
    expect(slider).toHaveValue('70');
    press('z', { ctrlKey: true }, screen.getByRole('textbox', { name: /拍の速さ/ }));
    expect(slider).toHaveValue('70');
    press('z', { ctrlKey: true }, slider);
    expect(slider).toHaveValue('42');
  });

  it('スペースで再生と一時停止を切り替える。ボタンの上では切り替えない', () => {
    openPage();
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
    press(' ');
    const play = screen.getByRole('button', { name: '再生' });
    press(' ', {}, play);
    expect(screen.getByRole('button', { name: '再生' })).toBeInTheDocument();
    press(' ');
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
  });

  it('演目を選ぶと設定の対象が変わり、並べ替えても同じ演目を追う', async () => {
    openPage();
    await userEvent.click(rows()[4]!);
    expect(screen.getByRole('heading', { level: 2, name: /熊/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '上へ' }));
    expect(rows()[3]).toHaveTextContent('熊');
    expect(rows()[3]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('heading', { level: 2, name: /熊/ })).toBeInTheDocument();
  });

  it('ファイルから読み込む。知らない形は置き換え、読めない物では何も変えない', async () => {
    const { container } = openPage();
    const input = container.querySelector<HTMLInputElement>('input[accept*="json"]')!;
    const choose = (text: string) =>
      act(async () => {
        fireEvent.change(input, { target: { files: [new File([text], 'show.json')] } });
        await Promise.resolve();
      });
    await choose('{ 壊れた');
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('JSON として読めない')
    );
    expect(rows()).toHaveLength(9);
    await choose(JSON.stringify({ meta: { bpm: 90 }, formations: [{ id: 'dragon', jp: '竜' }] }));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(screen.getByRole('status')).toHaveTextContent('球体に置き換えました');
    expect(screen.getByRole('textbox', { name: /拍の速さ/ })).toHaveValue('90');
  });

  it('BPM が書かれていないファイルでは、いまの BPM を変えない。長い演目も縮めない', async () => {
    const { container } = openPage();
    const bpm = screen.getByRole('textbox', { name: /拍の速さ/ });
    fireEvent.change(bpm, { target: { value: '96' } });
    const file = new File([JSON.stringify([{ id: 'bear', jp: '熊', dur: 185 }])], 'old.json');
    fireEvent.change(container.querySelector('input[accept*="json"]')!, {
      target: { files: [file] },
    });
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(bpm).toHaveValue('96');
    expect(screen.getByRole('slider', { name: '長さ' })).toHaveValue('185');
  });

  it('「先頭から通して再生」は、止まっていても先頭に戻って再生を始める', async () => {
    openPage();
    await userEvent.click(rows()[4]!);
    press(' ');
    const position = screen.getByRole('slider', { name: '再生位置' });
    expect(Number(position.getAttribute('aria-valuenow'))).toBeGreaterThan(100);
    await userEvent.click(screen.getByRole('button', { name: '先頭から通して再生' }));
    expect(Number(position.getAttribute('aria-valuenow'))).toBeLessThan(5);
    expect(screen.getByRole('button', { name: '一時停止' })).toBeInTheDocument();
  });

  it('飛ばせる機体は、機体ページの整備の状態から数える（運航ページと同じ数）', () => {
    openPage();
    const drones = () => screen.getByRole('slider', { name: '機数' });
    expect(drones()).toHaveAccessibleDescription(/^飛ばせる 650・/);
    localStorage.setItem(
      MAINT_KEY,
      JSON.stringify({ 'AS-001': { status: 'maint', date: '2026-04-18' } })
    );
    openPage();
    expect(drones()).toHaveAccessibleDescription(/^飛ばせる 649・/);
  });

  it('保存していない変更があるときだけ、ページを閉じる前に確かめる', async () => {
    const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    openPage();
    expect(asks()).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: '複製' }));
    expect(asks()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'このブラウザに保存' }));
    expect(asks()).toBe(false);
  });

  it('編集の途中で別のページへ移っても、戻ると続きから始められる', async () => {
    openPage();
    await userEvent.click(screen.getByRole('button', { name: '複製' }));
    cleanup();
    render(page);
    expect(rows()).toHaveLength(10);
    expect(screen.getByText('未保存')).toBeInTheDocument();
  });
});
