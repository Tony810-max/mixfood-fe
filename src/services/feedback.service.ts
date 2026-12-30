import axios from '@/lib/axios';
import type { FeedbackValues } from '@/pages/Feedback/feedbackSchema';

export type FeedbackCategory = 'WEBSITE' | 'FOOD';
export const feedbackService = {
  async submit(data: FeedbackValues & { category: FeedbackCategory }): Promise<{ id: number }> {
    const response = await axios.post<{ id: number }>('/feedback', data);
    if (!Number.isSafeInteger(response.data?.id) || response.data.id < 1) {
      throw new Error('Invalid feedback receipt');
    }
    return response.data;
  },
};
