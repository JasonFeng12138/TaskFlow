import { z } from 'zod';

export const calendarDate = z.iso.date().refine(day => !day.startsWith('0000'), 'Enter a year after 0000.');
export const calendarTimeZone = process.env.REMINDER_TIME_ZONE || 'Asia/Shanghai';
