import { useEffect, useState } from 'react';

export const dayMilliseconds = 24 * 60 * 60 * 1000;

export function localCalendarDay(date: Date) {
  // UTC is used for arithmetic on local calendar days, independent of DST.
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
}

export function isoDay(date: number) {
  return new Date(date).toISOString().slice(0, 10);
}

export function mondayOf(date: number) {
  return date - ((new Date(date).getUTCDay() + 6) % 7) * dayMilliseconds;
}

export function useCalendarDay() {
  const [today, setToday] = useState(() => localCalendarDay(new Date()));

  useEffect(() => {
    let timer: number;
    function update() {
      const now = new Date();
      setToday(localCalendarDay(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      window.clearTimeout(timer);
      timer = window.setTimeout(update, midnight.getTime() - now.getTime());
    }

    update();
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return today;
}
