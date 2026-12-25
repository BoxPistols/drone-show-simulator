import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DronePicker } from './DronePicker';

function renderPicker(over: Partial<React.ComponentProps<typeof DronePicker>> = {}) {
  const props = { povIndex: -1, pipBlocked: null, onRide: vi.fn(), onAddPip: vi.fn(), ...over };
  return { ...render(<DronePicker {...props} />), props };
}

describe('<DronePicker>', () => {
  it('rides the typed drone on Enter', async () => {
    const { props } = renderPicker();
    await userEvent.type(screen.getByLabelText('機体を指定'), 'as-42{Enter}');
    expect(props.onRide).toHaveBeenCalledWith(41);
  });

  it('reads full-width input the same way', async () => {
    const { props } = renderPicker();
    await userEvent.type(screen.getByLabelText('機体を指定'), 'ＡＳー０４２{Enter}');
    expect(props.onRide).toHaveBeenCalledWith(41);
  });

  it('does not ride on the Enter that confirms Japanese input', () => {
    const { props } = renderPicker();
    const input = screen.getByLabelText('機体を指定');
    fireEvent.change(input, { target: { value: '42' } });
    // 変換を確定する Enter。既定の動作（フォームの送信）を止める
    const notPrevented = fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(notPrevented).toBe(false);
    fireEvent.keyDown(input, { key: 'ArrowUp', keyCode: 229 });
    expect(input).toHaveValue('42');
    expect(props.onRide).not.toHaveBeenCalled();
  });

  it('shows an error and does not ride for an unknown id', async () => {
    const { props } = renderPicker();
    const input = screen.getByLabelText('機体を指定');
    await userEvent.type(input, 'AS-999{Enter}');
    expect(props.onRide).not.toHaveBeenCalled();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(/AS-001〜AS-660/);
  });

  it('steps the id with the arrow keys, starting from the current drone', async () => {
    renderPicker({ povIndex: 9 });
    const input = screen.getByLabelText('機体を指定');
    await userEvent.click(input);
    await userEvent.keyboard('{ArrowUp}');
    expect(input).toHaveValue('AS-011');
    await userEvent.keyboard('{ArrowDown}{ArrowDown}');
    expect(input).toHaveValue('AS-009');
  });

  it('adds a PiP and disables the button when no more fit', async () => {
    const { props, rerender } = renderPicker();
    await userEvent.type(screen.getByLabelText('機体を指定'), '7');
    await userEvent.click(screen.getByRole('button', { name: '小窓に追加' }));
    expect(props.onAddPip).toHaveBeenCalledWith(6);
    rerender(<DronePicker {...props} pipBlocked="小窓は 4 つまでです" />);
    expect(screen.getByRole('button', { name: '小窓に追加' })).toBeDisabled();
  });
});
