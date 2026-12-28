import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ScheduleEvent } from '~/data/schedule';
import { monthOf } from '../month';
import { groupByDate } from '../scheduleStore';
import { Calendar } from './Calendar';

const noop = () => {};

const EVENTS: ScheduleEvent[] = [
  {
    id: 'a',
    date: '2026-04-28',
    time: '19:00',
    type: 'show',
    title: '東京湾の星座',
    venue: '湾岸の会場',
    duration: 12,
  },
  {
    id: 'b',
    date: '2026-04-28',
    time: '10:00',
    type: 'maint',
    title: '点検',
    venue: '倉庫',
    duration: 60,
  },
];

const base = {
  month: '2026-04',
  selectedDate: '2026-04-28',
  todayKey: '2026-04-19',
  events: groupByDate(EVENTS),
  onPrev: noop,
  onToday: noop,
  onNext: noop,
  onSelect: noop,
};

/** 選んだ日と月をページと同じように動かす */
function Harness({ onSelect }: { onSelect?: (key: string) => void }) {
  const [date, setDate] = useState('2026-04-28');
  return (
    <Calendar
      {...base}
      month={monthOf(date)}
      selectedDate={date}
      onSelect={(key) => {
        setDate(key);
        onSelect?.(key);
      }}
    />
  );
}

describe('<Calendar>', () => {
  it('renders the month label and DOW headers', () => {
    render(<Calendar {...base} />);
    expect(screen.getByRole('heading', { name: /2026年 4月/ })).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
  });

  it('marks the selected day with aria-selected and today with aria-current=date', () => {
    render(<Calendar {...base} />);
    const selected = screen.getByRole('gridcell', { name: /4月28日.*東京湾の星座/ });
    expect(selected).toHaveAttribute('aria-selected', 'true');
    expect(selected).not.toHaveAttribute('aria-current');
    expect(screen.getByRole('gridcell', { name: /4月19日（日）、今日/ })).toHaveAttribute(
      'aria-current',
      'date'
    );
  });

  it('同じ日の予定を時刻の早い順に全部出す', () => {
    render(<Calendar {...base} />);
    expect(screen.getByRole('gridcell', { name: /4月28日/ })).toHaveAccessibleName(
      '4月28日（火）、整備 点検 10:00、本番 東京湾の星座 19:00'
    );
  });

  it('fires onPrev / onNext when the arrows are clicked', async () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    render(<Calendar {...base} onPrev={onPrev} onNext={onNext} />);
    await userEvent.click(screen.getByRole('button', { name: '前の月' }));
    await userEvent.click(screen.getByRole('button', { name: '次の月' }));
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it('タブで止まるのは 1 日だけで、矢印で月をまたいで動ける', () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    const stops = screen.getAllByRole('gridcell').filter((el) => el.tabIndex === 0);
    expect(stops).toHaveLength(1);

    fireEvent.keyDown(stops[0]!, { key: 'ArrowDown' });
    expect(onSelect).toHaveBeenLastCalledWith('2026-05-05');
    expect(screen.getByRole('heading', { name: /2026年 5月/ })).toBeInTheDocument();
    expect(document.activeElement).toHaveAttribute('data-date', '2026-05-05');

    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(onSelect).toHaveBeenLastCalledWith('2026-05-03');
    fireEvent.keyDown(document.activeElement!, { key: 'PageUp' });
    expect(onSelect).toHaveBeenLastCalledWith('2026-04-03');
  });

  it('選んだ日が無い月を見ているときも、1 日でタブが止まる', () => {
    render(<Calendar {...base} month="2026-07" />);
    const stops = screen.getAllByRole('gridcell').filter((el) => el.tabIndex === 0);
    expect(stops.map((el) => el.dataset.date)).toEqual(['2026-07-01']);
  });
});
