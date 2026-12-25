import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '~/components/ui/ToastProvider';
import { HUD_IDLE_MS } from './components/hudVisibility';
import type { HudInfo, ShowPrefs, ShowState } from './types';

/** 舞台（WebGL）の代わり。ページが渡してきた値を受け取るだけにして、画面側のつながりを確かめる */
interface StageOptions {
  stateRef: { current: ShowState };
  stageInset: { right: number; bottom: number };
  onPickDrone: (index: number, opts: { add: boolean }) => void;
  onHudTick: (info: HudInfo) => void;
}
let stage: StageOptions;
/** 舞台が 1 コマ描いて、いまの値を知らせてくる */
const stageDraws = (time = 3) => act(() => stage.onHudTick({ time, fps: 60, dpr: 1 }));
vi.mock('./hooks/useDroneShow', () => ({
  useDroneShow: (_root: HTMLElement | null, options: StageOptions) => {
    stage = options;
  },
}));
const { ShowPage } = await import('./ShowPage');

function renderPage(url = '/') {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ToastProvider>
        <ShowPage />
      </ToastProvider>
    </MemoryRouter>
  );
}
const root = () => document.querySelector<HTMLElement>('.show-page')!;
const playButton = () => screen.getByRole('button', { name: /一時停止|^再生/ });

describe('<ShowPage>', () => {
  beforeEach(() => {
    localStorage.clear();
    // 操作がすべて操作欄に並ぶ、PC の大きさ
    vi.stubGlobal('innerWidth', 1440);
    vi.stubGlobal('innerHeight', 900);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('has one heading, the menu, the controls and a named stage, always in the dark theme', () => {
    renderPage();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('navigation', { name: /プライマリ/ })).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: '再生コントロール' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /660 機のドローンが描く「球体」/ })).toBeInTheDocument();
    expect(root()).toHaveAttribute('data-theme', 'dark');
  });

  it('Space plays and pauses from the page, and only once from the focused button', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(playButton()).toHaveAccessibleName('一時停止 (Space)');
    await user.keyboard(' ');
    expect(playButton()).toHaveAccessibleName('再生 (Space)');
    act(() => playButton().focus());
    await user.keyboard(' ');
    expect(playButton()).toHaveAccessibleName('一時停止 (Space)');
    expect(stage.stateRef.current.playing).toBe(true);
  });

  it('leaves the arrows to the view radios, and uses them for acts elsewhere', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: /演目 2/ })).toHaveAttribute('aria-current', 'true');
    const view = within(screen.getByRole('radiogroup', { name: '視点' }));
    act(() => view.getByRole('radio', { name: '観客席' }).focus());
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: /演目 2/ })).toHaveAttribute('aria-current', 'true');
  });

  it('seeking moves the clock at once, even before the stage reports back', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.keyboard('3');
    expect(screen.getByText('経過時間').closest('p')).toHaveTextContent('円環3/9');
    expect(screen.getByText('経過時間').closest('p')).toHaveTextContent('01:20 / 06:08');
  });

  it('opens at the act in the URL with the clock already there, before the stage reports back', () => {
    renderPage('/?f=2');
    expect(screen.getByText('経過時間').closest('p')).toHaveTextContent('円環3/9');
    expect(screen.getByText('経過時間').closest('p')).toHaveTextContent('01:20 / 06:08');
  });

  it('picks an act from the list; the list keeps the controls on screen and gives way to settings', async () => {
    const user = userEvent.setup();
    renderPage();
    const opener = screen.getByRole('button', { name: /^演目を選ぶ/ });
    await user.click(opener);
    await user.click(screen.getByRole('menuitemradio', { name: /心臓/ }));
    expect(stage.stateRef.current.formationIndex).toBe(7);
    expect(opener).toHaveTextContent('心臓8/9');
    await user.click(opener);
    // 一覧の中でも、文字のキーは効く。設定がフォーカスを取っていくので、一覧は閉じる
    await user.keyboard('t');
    expect(screen.getByRole('dialog', { name: '演出設定' })).toHaveClass('open');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('switches the music from the bar without saying so twice', async () => {
    const user = userEvent.setup();
    renderPage();
    const music = screen.getByRole('button', { name: /音楽/ });
    expect(music).toHaveAttribute('aria-pressed', 'false');
    await user.keyboard('m');
    expect(music).toHaveAttribute('aria-pressed', 'true');
    // ボタンの絵で分かるので、知らせは出さない
    expect(screen.queryByText('音楽を入れました')).not.toBeInTheDocument();
  });

  it('opens the settings with T, shifts the stage, and closes with Escape', async () => {
    const user = userEvent.setup();
    renderPage();
    const closed = stage.stageInset;
    expect(closed.right).toBe(0);
    expect(closed.bottom).toBeGreaterThan(0);
    await user.keyboard('t');
    expect(screen.getByRole('dialog', { name: '演出設定' })).toHaveClass('open');
    expect(screen.getByRole('heading', { name: '演出設定' })).toHaveFocus();
    expect(stage.stageInset.right).toBeGreaterThan(0);
    await user.keyboard('{Escape}');
    expect(document.querySelector('#tweaks-panel')).not.toHaveClass('open');
    expect(stage.stageInset).toEqual(closed);
    // 開くのに使ったボタンが無いときは、見えない場所にフォーカスを残さない
    expect(document.body).toHaveFocus();
  });

  it('leaves nothing on <html> after the page is closed', () => {
    const names = ['--show-toast-top', '--show-toast-bottom', '--show-toast-right'];
    const values = () => names.map((n) => document.documentElement.style.getPropertyValue(n));
    const { unmount } = renderPage();
    expect(values()).not.toContain('');
    unmount();
    expect(values()).toEqual(['', '', '']);
  });

  it('H hides everything on purpose, says how to get it back, and H shows it again', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.keyboard('h');
    expect(root()).toHaveAttribute('data-hud', 'off');
    expect(screen.getByText(/操作欄が戻ります/)).toBeInTheDocument();
    await user.keyboard('h');
    expect(root()).toHaveAttribute('data-hud', 'shown');
    await user.keyboard('h');
    await user.keyboard('{Escape}');
    expect(root()).toHaveAttribute('data-hud', 'shown');
  });

  it('fades out after 4 quiet seconds while playing, but not while paused', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    renderPage();
    // 舞台の用意に時間がかかっている間は数えない
    act(() => void vi.advanceTimersByTime(HUD_IDLE_MS * 3));
    expect(root()).toHaveAttribute('data-hud', 'shown');
    stageDraws();
    act(() => void vi.advanceTimersByTime(HUD_IDLE_MS));
    expect(root()).toHaveAttribute('data-hud', 'idle');
    // Space で止めると、戻ってきてそのまま残る
    fireEvent.keyDown(document.body, { key: ' ' });
    expect(root()).toHaveAttribute('data-hud', 'shown');
    act(() => void vi.advanceTimersByTime(HUD_IDLE_MS * 3));
    expect(root()).toHaveAttribute('data-hud', 'shown');
  });

  it('keeps the controls when auto-hide is switched off, and remembers the choice', async () => {
    renderPage();
    await userEvent.keyboard('t');
    await userEvent.click(screen.getByRole('switch', { name: '操作欄を自動で隠す' }));
    expect(localStorage.getItem('astra-flock-hud-autohide')).toBe('false');
    // 観賞の設定（astra-flock-prefs）の形は変えない
    expect(localStorage.getItem('astra-flock-prefs')).not.toContain('autohide');
  });

  it('riding a drone from the stage shows its ID; a tap that only woke the controls does not', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    renderPage();
    stageDraws();
    act(() => void vi.advanceTimersByTime(HUD_IDLE_MS));
    fireEvent.pointerDown(root(), { pointerType: 'touch' });
    act(() => stage.onPickDrone(41, { add: false }));
    expect(document.querySelector('.view-pill')).not.toBeInTheDocument();
    fireEvent.pointerDown(root(), { pointerType: 'touch' });
    act(() => stage.onPickDrone(41, { add: false }));
    expect(document.querySelector('.view-pill')).toHaveTextContent('機体目線 AS-042');
  });

  it('says how to get back the first time a drone is ridden from the stage, and only once', () => {
    renderPage();
    act(() => stage.onPickDrone(280, { add: false }));
    expect(screen.getByText('AS-281 の目線です。× で観客席に戻ります')).toBeInTheDocument();
    act(() => stage.onPickDrone(41, { add: false }));
    expect(screen.queryByText(/AS-042 の目線です/)).not.toBeInTheDocument();
  });

  it('explains how to touch the stage once, after it is drawn', () => {
    const hint = /機体を押すとその目線に/;
    const first = renderPage();
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
    stageDraws();
    expect(screen.getByText(hint)).toBeInTheDocument();
    first.unmount();
    renderPage();
    stageDraws();
    expect(screen.queryByText(hint)).not.toBeInTheDocument();
  });

  describe('what is remembered for the next visit', () => {
    const saved = () => JSON.parse(localStorage.getItem('astra-flock-prefs')!) as ShowPrefs;

    it('starts from the seats after a visit that rode a drone through ?pov=', () => {
      renderPage('/?pov=AS-042').unmount();
      renderPage();
      expect(stage.stateRef.current.camera).toBe('orbit');
      expect(document.querySelector('.view-pill')).not.toBeInTheDocument();
    });

    it('does not keep the speed of ?speed=, but keeps one the user picked', async () => {
      const first = renderPage('/?speed=10');
      expect(stage.stateRef.current.speed).toBe(10);
      expect(saved().speed).toBe(1);
      await userEvent.keyboard('-');
      expect(saved().speed).toBe(5);
      first.unmount();
      renderPage();
      expect(stage.stateRef.current.speed).toBe(5);
    });

    it('turns the automatic turning off for reduced motion only until the user turns it on', async () => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('reduced-motion'),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }));
      const first = renderPage();
      expect(stage.stateRef.current.rotate).toBe(false);
      await userEvent.keyboard('t');
      await userEvent.click(screen.getByRole('switch', { name: '視点をゆっくり動かす' }));
      first.unmount();
      renderPage();
      expect(stage.stateRef.current.rotate).toBe(true);
    });
  });

  it('leaves nothing on the page it came from', () => {
    const { unmount } = renderPage();
    expect(document.documentElement.style.getPropertyValue('--show-toast-bottom')).not.toBe('');
    unmount();
    expect(document.documentElement.style.getPropertyValue('--show-toast-bottom')).toBe('');
    expect(document.body.className).toBe('');
  });
});
