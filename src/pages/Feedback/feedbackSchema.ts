import { z } from 'zod';

export const createFeedbackSchema = (ui: (text: string) => string) => z.object({
  message: z.string().trim().min(10, ui('Please describe the issue in at least 10 characters.')).max(2000, ui('Please keep your message under 2,000 characters.')),
  context: z.string().trim().max(200, ui('Please use no more than 200 characters.')),
  name: z.string().trim().max(100, ui('Please use no more than 100 characters.')),
  contact: z.string().trim().max(150, ui('Please use no more than 150 characters.')),
});
export type FeedbackValues = z.infer<ReturnType<typeof createFeedbackSchema>>;
