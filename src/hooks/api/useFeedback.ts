import { useMutation } from '@tanstack/react-query';
import { feedbackService } from '@/services/feedback.service';

export function useFeedback() {
  return useMutation({ mutationFn: feedbackService.submit, retry: false });
}
