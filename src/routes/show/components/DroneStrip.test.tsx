import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DroneStrip } from './DroneStrip';

describe('<DroneStrip>', () => {
  it('announces the drone being ridden and offers to change it or go back', async () => {
    const props = { povIndex: 41, onStep: vi.fn(), onOther: vi.fn(), onBack: vi.fn() };
    render(<DroneStrip {...props} />);
    expect(screen.getByRole('status')).toHaveTextContent('機体目線 AS-042');
    await userEvent.click(screen.getByRole('button', { name: /1 つ前の機体へ/ }));
    await userEvent.click(screen.getByRole('button', { name: /1 つ次の機体へ/ }));
    expect(props.onStep.mock.calls.flat()).toEqual([-1, 1]);
    await userEvent.click(screen.getByRole('button', { name: /別の機体の目線へ/ }));
    expect(props.onOther).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole('button', { name: '観客の視点に戻る' }));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});
