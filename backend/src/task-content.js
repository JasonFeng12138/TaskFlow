import { z } from 'zod';

export const taskTitle = z.string().trim().min(1).max(240);
export const taskContent = z.strictObject({
  title: taskTitle,
  description: z.string().max(20000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  tags: z.array(z.string().trim().min(1).max(40).transform(value => value.toUpperCase())).max(20),
});
