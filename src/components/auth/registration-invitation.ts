import { ROUTES } from '@/utils/const';

export const INVITATION_STORAGE_KEY = 'mixfood.registration-invitation-dismissed';
export const INVITATION_DELAY = 30_000;
export const INVITATION_COOLDOWN = 7 * 24 * 60 * 60 * 1000;

export function canInviteRegistration(pathname: string, dismissedAt: string | null, now: number): boolean {
  const browsingRoutes: readonly string[] = [ROUTES.HOME, ROUTES.ABOUT, ROUTES.MENU];
  if (!browsingRoutes.includes(pathname)) return false;
  const timestamp = Number(dismissedAt);
  return !dismissedAt || !Number.isFinite(timestamp) || timestamp < 0 || now - timestamp >= INVITATION_COOLDOWN;
}
