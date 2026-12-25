import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RangeInput } from './RangeInput';

function setup(value: number, max = 60) {
  const onChange = vi.fn();
  render(
    <>
      <label htmlFor="length">長さ</label>
      <RangeInput
        id="length"
        min={20}
        max={max}
        step={1}
        value={value}
        text={`${String(value)} 秒`}
        onChange={onChange}
      />
    </>
  );
  return { onChange, input: screen.getByRole('slider', { name: '長さ' }) };
}

describe('RangeInput', () => {
  it('reads out the value with its unit and reports changes as numbers', () => {
    const { input, onChange } = setup(30);
    expect(input).toHaveAttribute('aria-valuetext', '30 秒');
    fireEvent.change(input, { target: { value: '42' } });
    expect(onChange).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledWith(42);
  });

  it('colours the track up to the thumb', () => {
    expect(setup(30).input.style.getPropertyValue('--filled')).toBe('0.2500');
  });

  it('colours the whole track when there is nothing to choose', () => {
    expect(setup(20, 20).input.style.getPropertyValue('--filled')).toBe('1.0000');
  });
});
