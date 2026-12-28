import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createStore, type Store, useStoreValue } from './store';

function Seconds({ store, onRender }: { store: Store<{ time: number }>; onRender: () => void }) {
  const sec = useStoreValue(store, (v) => Math.floor(v.time));
  onRender();
  return <span>{sec} 秒</span>;
}

describe('store', () => {
  it('re-renders a part only when the value it reads changes', () => {
    const store = createStore({ time: 1.1 });
    const onRender = vi.fn();
    render(<Seconds store={store} onRender={onRender} />);
    const first = onRender.mock.calls.length;
    act(() => store.set({ time: 1.9 }));
    expect(onRender).toHaveBeenCalledTimes(first);
    act(() => store.set({ time: 2.05 }));
    expect(screen.getByText('2 秒')).toBeInTheDocument();
    expect(onRender.mock.calls.length).toBeGreaterThan(first);
  });

  it('stops notifying after unsubscribe and ignores the same value', () => {
    const store = createStore(1);
    const listener = vi.fn();
    const off = store.subscribe(listener);
    store.set(1);
    expect(listener).not.toHaveBeenCalled();
    store.set(2);
    off();
    store.set(3);
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
