import { useEffect, useState } from 'react';
import { toDateKey } from './dates';

/** 今日の日付（端末の日付、YYYY-MM-DD）。開いたまま日付が変わったら追従する */
export function useToday(): string {
  const [today, setToday] = useState(() => toDateKey(new Date()));

  useEffect(() => {
    const update = () => setToday(toDateKey(new Date()));
    // 次の 0 時を 1 秒過ぎたところで見直す
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const timer = setTimeout(update, midnight.getTime() - now.getTime());
    // 端末が眠っていた間はタイマーが進まないので、画面に戻ったときにも見直す
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [today]);

  return today;
}
