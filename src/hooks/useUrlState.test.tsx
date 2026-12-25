import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useUrlState } from './useUrlState';

interface State {
  q: string;
}
const read = (params: URLSearchParams): State => ({ q: params.get('q') ?? '' });
const write = ({ q }: State) => new URLSearchParams(q ? { q } : {});

function Page() {
  const [{ q }, patch] = useUrlState(read, write);
  return <input aria-label="検索" value={q} onChange={(e) => patch({ q: e.target.value })} />;
}

function open(path: string) {
  const router = createMemoryRouter([{ path: '/', element: <Page /> }], { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}
const box = () => screen.getByLabelText('検索');
const type = (value: string) => fireEvent.change(box(), { target: { value } });
/** 書き換えを待つ時間より長く進める */
const settle = () => act(() => vi.advanceTimersByTimeAsync(1000));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useUrlState', () => {
  it('URL から読んで始める', () => {
    open('/?q=042');
    expect(box()).toHaveValue('042');
  });

  it('打っている間は書き換えず、止まってから 1 回だけ書く。記号や空白も崩れない', async () => {
    const router = open('/');
    const states: string[] = [];
    router.subscribe(({ location }) => states.push(location.search));
    type('a');
    type('a &');
    type('a &b');
    expect(states).toEqual([]);
    await settle();
    expect(states).toEqual(['?q=a+%26b']);
    expect(box()).toHaveValue('a &b');
    // 履歴は増やさない（「戻る」で 1 文字ずつ戻らない）
    expect(router.state.historyAction).toBe('REPLACE');
  });

  it('リンクで URL の方が変わったら、書きかけの内容より URL を優先する', async () => {
    const router = open('/?q=1');
    type('12');
    await act(() => router.navigate('/?q=9'));
    expect(box()).toHaveValue('9');
    await settle();
    expect(box()).toHaveValue('9');
    expect(router.state.location.search).toBe('?q=9');
  });
});
