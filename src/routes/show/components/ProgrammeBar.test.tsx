import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { FORMATIONS } from '~/lib/formations';
import { ProgrammeBar } from './ProgrammeBar';
import { actProgress } from './progress';
import { hudStore } from './testing';

function renderBar(over: Partial<React.ComponentProps<typeof ProgrammeBar>> = {}) {
  const props = {
    formations: FORMATIONS,
    currentIndex: 0,
    hud: hudStore(),
    onSeek: vi.fn(),
    ...over,
  };
  return { ...render(<ProgrammeBar {...props} />), props };
}

describe('<ProgrammeBar>', () => {
  it('renders one button per act, as wide as the act is long', () => {
    renderBar();
    const acts = screen.getAllByRole('button');
    expect(acts).toHaveLength(FORMATIONS.length);
    acts.forEach((b, i) => expect(b).toHaveStyle({ flexGrow: String(FORMATIONS[i]!.dur) }));
  });

  it('tells when each act starts, in its name and in the label that appears on hover', () => {
    renderBar();
    // 波紋は、球体 42 秒・単螺旋 38 秒・円環 36 秒のあと
    const ripple = screen.getByRole('button', { name: '演目 4: 波紋（01:56 から、長さ 00:44）' });
    expect(ripple.querySelector('.act-tip')).toHaveTextContent('波紋 01:56 から');
  });

  it('marks the active act with aria-current', () => {
    renderBar({ currentIndex: 2 });
    const active = screen.getByRole('button', { name: /演目 3/ });
    expect(active).toHaveAttribute('aria-current', 'true');
    // siblings should not have it
    expect(screen.getByRole('button', { name: /演目 1/ })).not.toHaveAttribute('aria-current');
  });

  it('seeks when an act is clicked', async () => {
    const { props } = renderBar();
    await userEvent.click(screen.getByRole('button', { name: /演目 4/ }));
    expect(props.onSeek).toHaveBeenCalledWith(3);
  });

  it('fills only the current act, by scaling instead of changing the width', () => {
    const second = FORMATIONS[1]!;
    const { container, props } = renderBar({
      currentIndex: 1,
      hud: hudStore({ time: second.start + second.dur / 4 }),
    });
    const fills = container.querySelectorAll<HTMLElement>('.act-fill');
    expect(fills).toHaveLength(1);
    expect(fills[0]!.style.transform).toBe('scaleX(0.25)');
    act(() => props.hud.set({ ...props.hud.get(), time: second.start + second.dur / 2 }));
    expect(fills[0]!.style.transform).toBe('scaleX(0.5)');
  });

  it('is one Tab stop; arrows, Home and End move the act and the focus together', async () => {
    const onSeek = vi.fn();
    function Page() {
      const [index, setIndex] = useState(4);
      return (
        <ProgrammeBar
          formations={FORMATIONS}
          currentIndex={index}
          hud={hudStore()}
          onSeek={(i) => {
            onSeek(i);
            setIndex(i);
          }}
        />
      );
    }
    render(<Page />);
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole('button', { name: /演目 5/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('button', { name: /演目 6/ })).toHaveFocus();
    await user.keyboard('{Home}{ArrowLeft}');
    expect(screen.getByRole('button', { name: /演目 1/ })).toHaveFocus();
    await user.keyboard('{End}');
    expect(screen.getByRole('button', { name: /演目 9/ })).toHaveFocus();
    // 先頭でさらに ← を押しても、もう一度頭出ししない
    expect(onSeek.mock.calls.flat()).toEqual([5, 0, 8]);
    await user.tab();
    expect(document.body).toHaveFocus();
  });
});

describe('actProgress', () => {
  it('goes from 0 to 1 over the act and stays inside that range', () => {
    expect(actProgress(10, 20, 40)).toBe(0);
    expect(actProgress(30, 20, 40)).toBe(0.25);
    expect(actProgress(99, 20, 40)).toBe(1);
    expect(actProgress(5, 0, 0)).toBe(1);
  });
});
