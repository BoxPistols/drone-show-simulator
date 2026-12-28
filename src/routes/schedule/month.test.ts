import { describe, expect, it } from 'vitest';
import { addMonths, monthWeeks, sameDayIn } from './month';

describe('月の表', () => {
  it('その月の全部の日を、日曜始まりの週で並べる', () => {
    for (let i = 0; i < 24; i++) {
      const month = addMonths('2026-01', i);
      const weeks = monthWeeks(month);
      const days = weeks.flat();
      const [y, m] = month.split('-').map(Number);
      const inMonth = days.filter((d) => d.startsWith(month));
      expect(inMonth).toHaveLength(new Date(y!, m!, 0).getDate());
      expect(weeks.every((w) => w.length === 7)).toBe(true);
      expect(new Date(`${days[0]!}T12:00:00`).getDay()).toBe(0);
      expect(new Set(days).size).toBe(days.length);
    }
  });

  it('年をまたいで月を動かせる', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-04', -16)).toBe('2024-12');
  });

  it('翌月に無い日は、翌月の最後の日にする', () => {
    expect(sameDayIn('2026-01-31', 1)).toBe('2026-02-28');
    expect(sameDayIn('2026-03-31', -1)).toBe('2026-02-28');
    expect(sameDayIn('2026-04-15', 1)).toBe('2026-05-15');
  });
});
