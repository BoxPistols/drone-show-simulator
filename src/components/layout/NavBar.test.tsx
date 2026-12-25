import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { NavBar } from './NavBar';

function withRouter(initialPath: string, ui: React.ReactNode) {
  return render(<MemoryRouter initialEntries={[initialPath]}>{ui}</MemoryRouter>);
}

describe('<NavBar>', () => {
  it('renders the four primary nav links', () => {
    withRouter('/', <NavBar />);
    expect(screen.getByRole('link', { name: '観賞' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: '機体' })).toHaveAttribute('href', '/fleet');
    expect(screen.getByRole('link', { name: '振付' })).toHaveAttribute('href', '/choreography');
    expect(screen.getByRole('link', { name: '運航' })).toHaveAttribute('href', '/schedule');
  });

  it('marks the matching route as active', () => {
    withRouter('/fleet', <NavBar />);
    const fleet = screen.getByRole('link', { name: '機体' });
    expect(fleet).toHaveClass('active');
    expect(fleet).toHaveAttribute('aria-current', 'page');
    const show = screen.getByRole('link', { name: '観賞' });
    expect(show).not.toHaveClass('active');
  });

  it('配信の機能は無いので「ライブ配信中」の表示は出さない', () => {
    withRouter('/', <NavBar />);
    expect(screen.queryByRole('status', { name: /ライブ配信中/ })).not.toBeInTheDocument();
  });

  it('exposes a primary navigation landmark', () => {
    withRouter('/', <NavBar />);
    expect(screen.getByRole('navigation', { name: /プライマリ/ })).toBeInTheDocument();
  });

  it('明暗の切り替えを置く', () => {
    withRouter('/fleet', <NavBar />);
    expect(screen.getByRole('button', { name: /画面の明るさ/ })).toBeInTheDocument();
  });
});
