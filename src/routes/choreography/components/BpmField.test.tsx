import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { BpmField } from './BpmField';

function Host({ onChange }: { onChange: (v: number) => void }) {
  const [bpm, setBpm] = useState(120);
  return (
    <BpmField
      value={bpm}
      onChange={(v) => {
        setBpm(v);
        onChange(v);
      }}
    />
  );
}
const field = () => screen.getByRole('textbox', { name: /拍の速さ/ });

describe('<BpmField>', () => {
  it('1 文字ずつ打ち直しても、途中の数字が書き換わらない', async () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    await userEvent.clear(field());
    await userEvent.type(field(), '9');
    expect(field()).toHaveValue('9');
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.type(field(), '5');
    expect(onChange).toHaveBeenLastCalledWith(95);
  });

  it('範囲の外のまま離れると近い値に、空なら元の値に直す', async () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    await userEvent.clear(field());
    await userEvent.type(field(), '7');
    fireEvent.blur(field());
    expect(field()).toHaveValue('30');
    await userEvent.clear(field());
    fireEvent.blur(field());
    expect(field()).toHaveValue('30');
    expect(onChange).toHaveBeenLastCalledWith(30);
  });

  it('上下キーで 1 ずつ、Shift を足すと 10 ずつ変える', () => {
    const onChange = vi.fn();
    render(<Host onChange={onChange} />);
    fireEvent.keyDown(field(), { key: 'ArrowUp' });
    fireEvent.keyDown(field(), { key: 'ArrowDown', shiftKey: true });
    expect(onChange.mock.calls.map(([v]) => v as number)).toEqual([121, 111]);
  });
});
