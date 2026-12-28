import { addDays, noonOf } from '~/hooks/dates';

/** `YYYY-MM-DD` の月 → `YYYY-MM` */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const total = y! * 12 + (m! - 1) + n;
  return `${String(Math.floor(total / 12))}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** n か月後の同じ日。その月に無い日（31 日など）は月の最後の日にする */
export function sameDayIn(date: string, n: number): string {
  const month = addMonths(monthOf(date), n);
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const day = `${month}-${date.slice(8)}`;
  return day > last ? last : day;
}

/** 月の表に並べる日付。日曜に始まり土曜に終わる週を、月の全部の日が入るまで並べる */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);
  const weeks: string[][] = [];
  for (let day = addDays(first, -noonOf(first).getDay()); day <= last; ) {
    const week: string[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(day);
      day = addDays(day, 1);
    }
    weeks.push(week);
  }
  return weeks;
}
