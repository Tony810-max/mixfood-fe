import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { feedbackService } from '@/services/feedback.service';
import { ApiError } from '@/types';
import FeedbackPage from './index';

vi.mock('@/components/layout/Header', () => ({ default: () => null }));
vi.mock('@/components/layout/Footer', () => ({ default: () => null }));
vi.mock('@/services/feedback.service', () => ({ feedbackService: { submit: vi.fn() } }));
beforeEach(() => { vi.resetAllMocks(); document.cookie = 'lang=en;path=/'; });
afterEach(cleanup);
function show() { render(<QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}><LanguageProvider><MemoryRouter><FeedbackPage category="FOOD" /></MemoryRouter></LanguageProvider></QueryClientProvider>); }

describe('customer feedback form', () => {
  it('only confirms success after the server stores anonymous food feedback', async () => {
    vi.mocked(feedbackService.submit).mockResolvedValue({ id: 42 });
    show();
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'The noodles arrived cold.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await screen.findByText('Reference #42');
    expect(vi.mocked(feedbackService.submit).mock.calls[0][0]).toEqual({ category: 'FOOD', message: 'The noodles arrived cold.', context: '', name: '', contact: '' });
    expect(screen.queryByRole('button', { name: 'Send feedback' })).not.toBeInTheDocument();
  });
  it('keeps the message on a rate limit error and allows retry', async () => {
    vi.mocked(feedbackService.submit).mockRejectedValueOnce(new ApiError('limited', 429)).mockResolvedValueOnce({ id: 43 });
    show();
    fireEvent.change(screen.getByLabelText(/What happened/), { target: { value: 'The noodles arrived cold.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await screen.findByRole('alert');
    expect(screen.getByLabelText(/What happened/)).toHaveValue('The noodles arrived cold.');
    expect(screen.getByRole('alert')).toHaveTextContent('wait a minute');
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await screen.findByText('Reference #43');
  });
  it('does not submit blank feedback', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Send feedback' }));
    await waitFor(() => expect(screen.getByText('Please describe the issue in at least 10 characters.')).toBeInTheDocument());
    expect(feedbackService.submit).not.toHaveBeenCalled();
  });
});
