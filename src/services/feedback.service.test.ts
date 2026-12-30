import { afterEach, describe, expect, it, vi } from 'vitest';
import axios from '@/lib/axios';
import { feedbackService } from './feedback.service';

vi.mock('@/lib/axios', () => ({ default: { post: vi.fn() } }));
afterEach(() => vi.resetAllMocks());
describe('feedback persistence receipt', () => {
  const values = { category: 'WEBSITE' as const, message: 'The search is not working.', name: '', contact: '', context: '' };
  it('rejects malformed success responses instead of confirming an unsaved message', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: {} });
    await expect(feedbackService.submit(values)).rejects.toThrow('Invalid feedback receipt');
  });
  it('returns the reference supplied by the backend', async () => {
    vi.mocked(axios.post).mockResolvedValue({ data: { id: 42 } });
    await expect(feedbackService.submit(values)).resolves.toEqual({ id: 42 });
  });
});
