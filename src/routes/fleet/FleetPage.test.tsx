import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as FleetModule from '~/lib/fleet';
import { ToastProvider } from '~/components/ui/ToastProvider';
import { FleetPage } from './FleetPage';

const ALL = 660;
/** テストで並べる機体の数。660 機を描くと 1 件に数秒かかるので、全機が要るもの以外は先頭の 48 機で動かす */
const FEW = 48;
let size = FEW;
/** 全機を描く 1 件に許す時間（ミリ秒）。既定の 5 秒では、混み合った機械で足りないことがある */
const ALL_TIMEOUT = 20_000;

vi.mock('~/lib/fleet', async (importOriginal) => {
  const real = await importOriginal<typeof FleetModule>();
  return { ...real, generateFleet: () => real.generateFleet().slice(0, size) };
});

function Where() {
  const { search } = useLocation();
  return <output data-testid="url">{search}</output>;
}

function renderPage(path = '/fleet') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <FleetPage />
        <Where />
      </ToastProvider>
    </MemoryRouter>
  );
}

// 並んだマスを役割と名前で探すと遅いので、マスは ID で、ほかは範囲を絞って探す
const cells = () => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'));
const cell = (id: string) => document.getElementById(id)!;
const drawer = () => document.querySelector<HTMLElement>('aside');
const header = () => within(document.querySelector<HTMLElement>('.fleet-header')!);
const filters = () => within(document.querySelector<HTMLElement>('.fl-filters')!);
const count = () => document.querySelector<HTMLElement>('[role="status"]')!;
/** 絞り込みのボタンに出ている機体数 */
const countOf = (name: RegExp) =>
  Number(/\d+$/.exec(filters().getByRole('button', { name }).textContent)?.[0]);

/** CSS の列数はテスト環境に無いので、4 列として扱う */
function fourColumns() {
  document.querySelector<HTMLElement>('[role="listbox"]')!.style.gridTemplateColumns =
    '1fr 1fr 1fr 1fr';
}

afterEach(() => {
  vi.useRealTimers();
  size = FEW;
});

describe('<FleetPage> 格子', () => {
  it('660 マスのうちタブで止まるのは 1 マスだけで、矢印で動く', { timeout: ALL_TIMEOUT }, () => {
    size = ALL;
    renderPage();
    fourColumns();
    expect(cells()).toHaveLength(ALL);
    expect(cells().filter((el) => el.tabIndex === 0)).toEqual([cell('AS-001')]);

    act(() => cell('AS-001').focus());
    fireEvent.keyDown(cell('AS-001'), { key: 'ArrowRight' });
    expect(cell('AS-002')).toHaveFocus();
    fireEvent.keyDown(cell('AS-002'), { key: 'ArrowDown' });
    expect(cell('AS-006')).toHaveFocus();
    expect(cell('AS-006')).toHaveAttribute('tabindex', '0');
    expect(cell('AS-001')).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(cell('AS-006'), { key: 'End' });
    expect(cell('AS-660')).toHaveFocus();
  });

  it('Enter で詳細を開き、開いている間は矢印で次の機体に替わり、Esc で閉じて元のマスへ戻る', () => {
    renderPage();
    fourColumns();
    act(() => cell('AS-001').focus());
    fireEvent.keyDown(cell('AS-001'), { key: 'Enter' });
    expect(drawer()).toHaveAccessibleName('AS-001 の詳細');
    expect(cell('AS-001')).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(cell('AS-001'), { key: 'ArrowRight' });
    expect(drawer()).toHaveAccessibleName('AS-002 の詳細');

    fireEvent.keyDown(cell('AS-002'), { key: 'Escape' });
    expect(drawer()).not.toBeInTheDocument();
    expect(cell('AS-002')).toHaveFocus();
  });

  it('状態は色だけでなく、名前にも出す', () => {
    renderPage();
    const states = cells().map((el) => el.getAttribute('aria-label') ?? '');
    for (const word of ['稼働中', '充電中', '待機', '整備']) {
      expect(states.some((s) => s.includes(` ${word} `))).toBe(true);
    }
  });
});

describe('<FleetPage> 絞り込みと検索', () => {
  it('絞り込みと検索が件数に出て、0 件なら条件を消せる', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(count()).toHaveTextContent(`${String(FEW)} / ${String(FEW)}`);

    const inMaint = countOf(/整備/);
    expect(inMaint).toBeGreaterThan(0);
    await user.click(filters().getByRole('button', { name: /整備/ }));
    expect(count()).toHaveTextContent(`${String(inMaint)} / ${String(FEW)}`);
    expect(cells()).toHaveLength(inMaint);
    expect(filters().getByRole('button', { name: /整備/ })).toHaveAttribute('aria-pressed', 'true');

    await user.type(header().getByRole('searchbox'), '999');
    expect(count()).toHaveTextContent(`0 / ${String(FEW)}`);
    await user.click(screen.getByRole('button', { name: '条件を消す' }));
    expect(count()).toHaveTextContent(`${String(FEW)} / ${String(FEW)}`);
    expect(header().getByRole('searchbox')).toHaveFocus();
  });

  it('検索の Enter で先頭の機体を開く。変換を確定する Enter では開かない', () => {
    renderPage();
    const box = header().getByRole('searchbox');
    fireEvent.change(box, { target: { value: '０４２' } });
    fireEvent.keyDown(box, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(box, { key: 'Enter', keyCode: 229 });
    expect(drawer()).not.toBeInTheDocument();
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(drawer()).toHaveAccessibleName('AS-042 の詳細');
  });

  it('表示の状態を URL に残し、URL から開き直せる', () => {
    vi.useFakeTimers();
    renderPage();
    fireEvent.click(header().getByRole('radio', { name: '一覧' }));
    fireEvent.click(filters().getByRole('button', { name: /充電中/ }));
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId('url')).toHaveTextContent('?view=table&filter=charging');
  });

  it('URL の機体を最初から開く', () => {
    renderPage('/fleet?id=AS-042');
    expect(drawer()).toHaveAccessibleName('AS-042 の詳細');
    expect(cell('AS-042')).toHaveAttribute('tabindex', '0');
  });

  it('URL に居ない機体の番号があれば、選んでいないのと同じに扱う', () => {
    renderPage('/fleet?id=AS-999');
    expect(drawer()).toBeNull();
    fourColumns();
    act(() => cell('AS-001').focus());
    fireEvent.keyDown(cell('AS-001'), { key: 'ArrowRight' });
    expect(cell('AS-002')).toHaveFocus();
    expect(drawer()).toBeNull();
  });
});

describe('<FleetPage> 一覧', () => {
  it('行もキーボードで選べて、タブで止まるのは 1 行だけ', () => {
    renderPage('/fleet?view=table');
    const rows = Array.from(document.querySelectorAll<HTMLElement>('tbody button'));
    expect(rows).toHaveLength(FEW);
    expect(rows.filter((el) => el.tabIndex === 0)).toHaveLength(1);
    act(() => rows[0]!.focus());
    fireEvent.keyDown(rows[0]!, { key: 'ArrowDown' });
    expect(rows[1]).toHaveFocus();
    fireEvent.click(rows[1]!);
    expect(drawer()).toHaveAccessibleName('AS-002 の詳細');
    expect(rows[1]).toHaveAttribute('aria-current', 'true');
  });

  it('見出しを押すと並べ替わり、もう一度押すと逆順になる', () => {
    renderPage('/fleet?view=table');
    const head = within(document.querySelector<HTMLElement>('thead')!);
    const battery = head.getByRole('columnheader', { name: '電池' });
    const bats = () =>
      Array.from(document.querySelectorAll('tbody .bat-v'), (el) => parseInt(el.textContent, 10));
    fireEvent.click(within(battery).getByRole('button'));
    expect(battery).toHaveAttribute('aria-sort', 'ascending');
    expect(bats()[0]).toBe(Math.min(...bats()));
    fireEvent.click(within(battery).getByRole('button'));
    expect(battery).toHaveAttribute('aria-sort', 'descending');
    expect(bats()[0]).toBe(Math.max(...bats()));
  });
});

describe('<FleetPage> 整備', () => {
  it('保存できないときは「整備に入れました」と言わず、保存できなかったと知らせる', async () => {
    const user = userEvent.setup();
    renderPage('/fleet?id=AS-001');
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    await user.click(within(drawer()!).getByRole('button', { name: '整備に入れる' }));
    expect(screen.getByText(/^保存できませんでした/)).toBeInTheDocument();
    expect(screen.queryByText(/整備に入れました/)).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it('整備に入れると件数・格子・記録が変わり、開き直しても残る', async () => {
    const user = userEvent.setup();
    const { unmount } = renderPage('/fleet?id=AS-001');
    const before = countOf(/整備/);
    await user.click(within(drawer()!).getByRole('button', { name: '整備に入れる' }));
    expect(countOf(/整備/)).toBe(before + 1);
    expect(cell('AS-001')).toHaveAccessibleName(/整備/);
    expect(within(drawer()!).getByText('整備に入れた')).toBeInTheDocument();
    unmount();

    renderPage('/fleet?id=AS-001');
    expect(cell('AS-001')).toHaveAccessibleName(/整備/);
    await user.click(within(drawer()!).getByRole('button', { name: '整備を終える' }));
    expect(cell('AS-001')).toHaveAccessibleName(/待機/);
  });
});
