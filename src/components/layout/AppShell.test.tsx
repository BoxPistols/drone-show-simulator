import { act, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppShell } from './AppShell';
import { FullscreenLayout } from './FullscreenLayout';

const HOME_TITLE = document.title;

function renderAt(path: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/',
        element: <FullscreenLayout />,
        children: [{ index: true, element: <p>舞台</p> }],
      },
      {
        element: <AppShell />,
        children: [
          { path: '/fleet', element: <main>機体の中身</main> },
          { path: '/schedule', element: <main>運航の中身</main> },
        ],
      },
    ],
    { initialEntries: [path] }
  );
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  window.localStorage.setItem('astra-flock-theme', 'light');
});

describe('ページの枠', () => {
  it('main は 1 つだけで、スキップのリンクは本文へつながる', () => {
    renderAt('/fleet');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    const skip = screen.getByRole('link', { name: 'メインコンテンツへスキップ' });
    const target = document.querySelector(skip.getAttribute('href')!);
    expect(target).toContainElement(screen.getByRole('main'));
    expect(target).toHaveAttribute('tabindex', '-1');
  });

  it('ページごとに題名を変え、観賞ページでは元に戻す', async () => {
    const router = renderAt('/fleet');
    expect(document.title).toBe('機体管理 — 星群');
    await act(() => router.navigate('/schedule'));
    expect(document.title).toBe('運航スケジュール — 星群');
    await act(() => router.navigate('/'));
    expect(document.title).toBe(HOME_TITLE);
  });

  it('末尾に / が付いた URL でも、同じ題名になる', () => {
    renderAt('/schedule/');
    expect(document.title).toBe('運航スケジュール — 星群');
  });

  it('観賞ページにいる間だけ、明るい表示を選んでいても暗くする', async () => {
    const root = document.documentElement;
    const router = renderAt('/fleet');
    await act(() => router.navigate('/'));
    expect(root).toHaveAttribute('data-theme', 'dark');
    expect(root).toHaveAttribute('data-stage');
    await act(() => router.navigate('/schedule'));
    expect(root).not.toHaveAttribute('data-stage');
  });
});
