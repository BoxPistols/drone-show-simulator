import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '~/components/ui/ToastProvider';
import { MAINT_KEY } from '~/hooks/maintenance';
import { SchedulePage } from './SchedulePage';
import { STORE_KEY } from './scheduleStore';

/** 2026-04-19 は日曜。見本の公演は 4 月 25 日（土）になる */
const NOW = new Date(2026, 3, 19, 10, 0);

function renderPage(path = '/schedule') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <SchedulePage />
      </ToastProvider>
    </MemoryRouter>
  );
}

const panel = () => within(screen.getByRole('complementary'));
const day = (key: string) => document.querySelector<HTMLElement>(`[data-date="${key}"]`)!;
const monthTitle = () => screen.getByRole('heading', { name: /^\d+年 \d+月$/ });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

describe('<SchedulePage> 日付', () => {
  it('「今日」は実際の日付で、いちばん近い予定を最初に開く', () => {
    renderPage();
    expect(day('2026-04-19')).toHaveAttribute('aria-current', 'date');
    // 4 月 25 日の公演の 4 日前にある技術確認
    expect(panel().getByRole('heading', { name: '4月21日（火）' })).toBeInTheDocument();
    expect(panel().getByText('あと2日')).toBeInTheDocument();
  });

  it('5 月の予定を選ぶと、月の見出しも 5 月になる', () => {
    renderPage('/schedule?date=2026-05-09');
    expect(monthTitle()).toHaveTextContent('2026年 5月');
    expect(panel().getByRole('heading', { name: '5月9日（土）' })).toBeInTheDocument();
    expect(panel().getByRole('heading', { name: '特別公演' })).toBeInTheDocument();
  });

  it('月だけを動かしても選んだ日は変わらず、「今日」で戻れる', () => {
    renderPage();
    fireEvent.click(screen.getByRole('button', { name: '次の月' }));
    fireEvent.click(screen.getByRole('button', { name: '次の月' }));
    expect(monthTitle()).toHaveTextContent('2026年 6月');
    expect(panel().getByRole('heading', { name: '4月21日（火）' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '今日' }));
    expect(monthTitle()).toHaveTextContent('2026年 4月');
    expect(panel().getByRole('heading', { name: '4月19日（日）' })).toBeInTheDocument();
  });

  it('別の予定に替わったら、中身を上から見せる', () => {
    renderPage();
    const aside = document.querySelector('aside')!;
    aside.scrollTop = 300;
    fireEvent.click(panel().getByRole('button', { name: '次の予定' }));
    expect(aside.scrollTop).toBe(0);
  });

  it('予定の無い日には、追加と次の予定への道を出す', () => {
    renderPage('/schedule?date=2026-04-20');
    expect(panel().getByText('この日の予定はありません')).toBeInTheDocument();
    fireEvent.click(panel().getByRole('button', { name: /^次の予定：4月21日/ }));
    expect(panel().getByRole('heading', { name: '技術確認' })).toBeInTheDocument();
  });
});

describe('<SchedulePage> 確認と担当', () => {
  it('印と返事を予定ごとに保存し、開き直しても残る', () => {
    const { unmount } = renderPage('/schedule?date=2026-04-25');
    const box = () => panel().getByRole('checkbox', { name: /音と光/ });
    expect(box()).not.toBeChecked();
    fireEvent.click(box());
    fireEvent.click(panel().getByRole('button', { name: '小林 陽子：返事待ち' }));
    unmount();

    renderPage('/schedule?date=2026-04-25');
    expect(box()).toBeChecked();
    expect(panel().getByRole('button', { name: '小林 陽子：参加' })).toBeInTheDocument();
    // 別の日の予定には影響しない
    fireEvent.click(day('2026-04-26'));
    expect(box()).not.toBeChecked();
  });

  it('整備中の機体の分だけ足りないことを知らせる', () => {
    renderPage('/schedule?date=2026-04-25');
    expect(panel().getByText(/整備中のため 10機足りません/)).toBeInTheDocument();
    expect(panel().getByRole('link', { name: '整備中の機体を見る' })).toHaveAttribute(
      'href',
      '/fleet?filter=maint'
    );
  });

  it('日付の下に、残り日数・機体・確認の進みを 1 行で出し、印を付けると進む', () => {
    renderPage('/schedule?date=2026-04-25');
    const line = () => document.querySelector('.sc-ready')!;
    expect(line()).toHaveTextContent('あと6日機体 650 / 660確認 5 / 8');
    fireEvent.click(panel().getByRole('checkbox', { name: /音と光/ }));
    expect(line()).toHaveTextContent('確認 6 / 8');
    // 整備の予定には使う機体が無い。終わった予定と、予定の無い日には、日数だけを出す
    fireEvent.click(day('2026-04-28'));
    expect(line()).toHaveTextContent(/^あと9日確認 0 \/ 3$/);
    fireEvent.click(day('2026-04-12'));
    expect(line()).toHaveTextContent(/^7日前$/);
    fireEvent.click(day('2026-04-20'));
    expect(line()).toHaveTextContent(/^明日$/);
  });

  it('機体ページで整備に入れた機体は、飛ばせる数から引く', () => {
    const changes = { 'AS-001': { status: 'maint', date: '2026-04-18' } };
    window.localStorage.setItem(MAINT_KEY, JSON.stringify(changes));
    renderPage('/schedule?date=2026-04-25');
    expect(document.querySelector('.sc-ready')).toHaveTextContent('機体 649 / 660');
    expect(panel().getByText(/整備中のため 11機足りません/)).toBeInTheDocument();
  });

  it('招集の文面を実際にコピーする', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderPage('/schedule?date=2026-04-25');
    fireEvent.click(panel().getByRole('button', { name: '招集の文面をコピー' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('【招集】東京湾の星座'));
    expect(screen.getByText('招集の文面をコピーしました')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe('<SchedulePage> 予定の追加・編集・削除', () => {
  const openForm = () => {
    fireEvent.click(screen.getByRole('button', { name: '予定を追加' }));
    return within(screen.getByRole('dialog', { name: '予定を追加' }));
  };

  it('足した予定がカレンダーに出て、直すことも消すこともできる', () => {
    renderPage();
    const form = openForm();
    fireEvent.change(form.getByLabelText('名前'), { target: { value: '港の夜' } });
    fireEvent.change(form.getByLabelText('日付'), { target: { value: '2026-05-20' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(monthTitle()).toHaveTextContent('2026年 5月');
    expect(day('2026-05-20')).toHaveAccessibleName(/本番 港の夜 19:00/);

    fireEvent.click(panel().getByRole('button', { name: '編集' }));
    const edit = within(screen.getByRole('dialog', { name: '予定を直す' }));
    fireEvent.change(edit.getByLabelText('開始'), { target: { value: '20:30' } });
    fireEvent.click(edit.getByRole('button', { name: '保存' }));
    expect(day('2026-05-20')).toHaveAccessibleName(/港の夜 20:30/);

    fireEvent.click(panel().getByRole('button', { name: '削除' }));
    expect(day('2026-05-20')).toHaveAccessibleName(/港の夜/);
    fireEvent.click(panel().getByRole('button', { name: '本当に削除する' }));
    expect(day('2026-05-20')).not.toHaveAccessibleName(/港の夜/);
  });

  it('機体が足りる予定では、飛ばせる数を使う数の隣に出す', () => {
    renderPage();
    const form = openForm();
    fireEvent.change(form.getByLabelText('名前'), { target: { value: '港の夜' } });
    fireEvent.change(form.getByLabelText('機体の数'), { target: { value: '480' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(document.querySelector('.sc-ready')).toHaveTextContent('機体 480 / 480');
    expect(panel().getByText('飛ばせるのは 650機')).toBeInTheDocument();
    expect(panel().queryByText(/足りません/)).not.toBeInTheDocument();
  });

  it('自分で足した予定には、架空の担当を出さない。招集の文面にも書かない', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderPage('/schedule?date=2026-04-25');
    expect(panel().getByRole('heading', { name: /^担当（見本）/ })).toBeInTheDocument();
    const form = openForm();
    fireEvent.change(form.getByLabelText('名前'), { target: { value: '港の夜' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(panel().queryByText('森 亮太')).not.toBeInTheDocument();
    fireEvent.click(panel().getByRole('button', { name: '招集の文面をコピー' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('【招集】港の夜'));
    expect(writeText).not.toHaveBeenCalledWith(expect.stringMatching(/担当|返事/));
    vi.unstubAllGlobals();
  });

  it('整備では、はじめの値が整備向きになり、飛ばせる数とは比べない', () => {
    renderPage();
    const form = openForm();
    const value = (label: string) => form.getByLabelText<HTMLInputElement>(label).value;
    fireEvent.click(form.getByRole('radio', { name: '整備' }));
    expect([value('開始'), value('長さ'), value('機体の数')]).toEqual(['10:00', '60', '']);
    // 自分で変えた欄は、種類を替えても残る
    fireEvent.change(form.getByLabelText('長さ'), { target: { value: '45' } });
    fireEvent.click(form.getByRole('radio', { name: '本番' }));
    expect([value('開始'), value('長さ'), value('機体の数')]).toEqual(['19:00', '45', '660']);
    fireEvent.click(form.getByRole('radio', { name: '整備' }));

    fireEvent.change(form.getByLabelText('名前'), { target: { value: '全機の点検' } });
    fireEvent.change(form.getByLabelText('機体の数'), { target: { value: '660' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(panel().getByText('660機を点検')).toBeInTheDocument();
    expect(panel().queryByText(/足りません/)).not.toBeInTheDocument();
    expect(document.querySelector('.sc-ready')).toHaveTextContent(/^あと2日確認 0 \/ 3$/);
  });

  it('別の月を見ながら追加すると、見ている月の日付から始まる', () => {
    renderPage();
    const firstDate = () => {
      const { value } = openForm().getByLabelText<HTMLInputElement>('日付');
      fireEvent.click(screen.getByRole('button', { name: 'やめる' }));
      return value;
    };
    expect(firstDate()).toBe('2026-04-21');
    fireEvent.click(screen.getByRole('button', { name: '次の月' }));
    expect(firstDate()).toBe('2026-05-01');
    fireEvent.click(day('2026-05-09'));
    fireEvent.click(screen.getByRole('button', { name: '前の月' }));
    expect(firstDate()).toBe('2026-04-19'); // 今月に戻ったら今日
  });

  it('保存できないときは「保存しました」と言わない', () => {
    renderPage();
    const spy = vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceeded');
    });
    const form = openForm();
    fireEvent.change(form.getByLabelText('名前'), { target: { value: '港の夜' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(screen.getByRole('status')).toHaveTextContent('保存できませんでした');
    spy.mockRestore();
  });

  it('Enter だけでは保存せず、⌘ か Ctrl と一緒なら保存する。変換中は保存しない', () => {
    renderPage();
    const name = openForm().getByLabelText('名前');
    fireEvent.change(name, { target: { value: '港の夜' } });
    fireEvent.keyDown(name, { key: 'Enter' });
    fireEvent.keyDown(name, { key: 'Enter', metaKey: true, isComposing: true });
    fireEvent.keyDown(name, { key: 'Enter', ctrlKey: true, keyCode: 229 });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(name, { key: 'Enter', metaKey: true });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(day('2026-04-21')).toHaveAccessibleName(/港の夜/);
  });

  it('足りない所を欄のそばに出し、そこへフォーカスを移す', () => {
    renderPage();
    const form = openForm();
    fireEvent.change(form.getByLabelText('機体の数'), { target: { value: '661' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(form.getByLabelText('名前')).toHaveFocus();
    expect(form.getByLabelText('名前')).toHaveAccessibleDescription('名前を入れてください');
    expect(form.getByLabelText('機体の数')).toHaveAttribute('aria-invalid', 'true');
  });

  it('全角で打った数も受け付ける', () => {
    renderPage();
    const form = openForm();
    fireEvent.change(form.getByLabelText('名前'), { target: { value: '港の夜' } });
    fireEvent.change(form.getByLabelText('長さ'), { target: { value: '９０' } });
    fireEvent.change(form.getByLabelText('機体の数'), { target: { value: ' ３００ ' } });
    fireEvent.click(form.getByRole('button', { name: '保存' }));
    expect(panel().getByText('90分')).toBeInTheDocument();
    expect(panel().getByText(/300機を使う/)).toBeInTheDocument();
  });

  it('外側を押し間違えても、書いた内容は消えない。Esc では閉じる', () => {
    renderPage();
    const name = openForm().getByLabelText('名前');
    fireEvent.change(name, { target: { value: '港の夜' } });
    fireEvent.click(screen.getByRole('dialog').parentElement!);
    expect(name).toHaveValue('港の夜');
    expect(name).toBeInTheDocument();
    fireEvent.keyDown(name, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('見本の予定は隠せて、直したり消したりはできない', () => {
    renderPage();
    expect(panel().getByText('見本の予定')).toBeInTheDocument();
    expect(panel().queryByRole('button', { name: '編集' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: '見本の予定を出す' }));
    expect(document.querySelectorAll('.cal-ev')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'CSV で保存' })).toBeDisabled();
  });

  it('壊れた保存内容は使わず、見本から始める', () => {
    window.localStorage.setItem(STORE_KEY, '{"events":"壊れた値"}');
    renderPage();
    expect(document.querySelectorAll('.cal-ev').length).toBeGreaterThan(0);
  });
});
