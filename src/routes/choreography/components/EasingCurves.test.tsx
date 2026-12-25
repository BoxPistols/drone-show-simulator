import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { EasingCurves } from './EasingCurves';
import { EASING_NAMES } from '~/types/formations';

describe('<EasingCurves>', () => {
  it('renders one radio per easing curve', () => {
    render(<EasingCurves selected="Ease-both" onChange={() => {}} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(EASING_NAMES.length);
  });

  it('marks the selected curve with aria-checked', () => {
    render(<EasingCurves selected="Elastic" onChange={() => {}} />);
    const elastic = screen.getByRole('radio', { name: '弾む' });
    expect(elastic).toHaveAttribute('aria-checked', 'true');
    const linear = screen.getByRole('radio', { name: '一定' });
    expect(linear).toHaveAttribute('aria-checked', 'false');
  });

  it('calls onChange with the clicked easing name', async () => {
    const onChange = vi.fn();
    render(<EasingCurves selected="Linear" onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: '減速' }));
    expect(onChange).toHaveBeenCalledWith('Ease-out');
  });

  it('矢印キーで選び替え、フォーカスも移る。端の次は反対の端', async () => {
    const onChange = vi.fn();
    render(<EasingCurves selected="Linear" onChange={onChange} />);
    screen.getByRole('radio', { name: '一定' }).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(onChange).toHaveBeenLastCalledWith('Ease-in');
    expect(screen.getByRole('radio', { name: '加速' })).toHaveFocus();
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(onChange).toHaveBeenLastCalledWith('Elastic');
  });

  it('exposes a radiogroup landmark', () => {
    render(<EasingCurves selected="Linear" onChange={() => {}} />);
    expect(screen.getByRole('radiogroup', { name: '補間曲線' })).toBeInTheDocument();
  });
});
