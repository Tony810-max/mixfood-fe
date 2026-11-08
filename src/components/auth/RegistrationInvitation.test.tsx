import { act, cleanup, render, screen, fireEvent } from '@testing-library/react';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LanguageProvider } from '@/contexts/LanguageContext';
import RegistrationInvitation from './RegistrationInvitation';
import { INVITATION_STORAGE_KEY } from './registration-invitation';

const auth = vi.hoisted(() => ({ isAuthenticated: false, isLoading: false }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
beforeEach(() => { vi.useFakeTimers(); localStorage.clear(); auth.isAuthenticated = false; document.cookie = 'lang=en;path=/'; });
afterEach(() => { cleanup(); vi.useRealTimers(); });
function show(route = '/') { return render(<LanguageProvider><MemoryRouter initialEntries={[route]}><RegistrationInvitation /></MemoryRouter></LanguageProvider>); }

describe('registration invitation', () => {
  it('keeps the 30-second browsing countdown when navigating between public pages', () => {
    render(<LanguageProvider><MemoryRouter><Link to="/about">Go to About</Link><RegistrationInvitation /></MemoryRouter></LanguageProvider>);
    act(() => vi.advanceTimersByTime(20_000));
    fireEvent.click(screen.getByRole('link', { name: 'Go to About' }));
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('waits 30 seconds, links to real registration and remembers dismissal', () => {
    show();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(29_999));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole('link', { name: 'Create my account' })).toHaveAttribute('href', '/register');
    fireEvent.click(screen.getByRole('button', { name: 'Maybe later' }));
    expect(localStorage.getItem(INVITATION_STORAGE_KEY)).not.toBeNull();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('does not interrupt typing and waits until the field is left', () => {
    show('/about');
    const input = document.createElement('input'); document.body.appendChild(input); input.focus();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    input.blur(); input.remove();
    act(() => vi.advanceTimersByTime(5000));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
  it('does not invite signed-in guests or interrupt QR ordering', () => {
    auth.isAuthenticated = true;
    const first = show(); act(() => vi.advanceTimersByTime(40_000));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); first.unmount();
    auth.isAuthenticated = false;
    show('/q/token/menu'); act(() => vi.advanceTimersByTime(40_000));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
