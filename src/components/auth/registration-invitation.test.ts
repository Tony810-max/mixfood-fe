import { describe, expect, it } from 'vitest';
import { canInviteRegistration, INVITATION_COOLDOWN } from './registration-invitation';

describe('registration invitation eligibility', () => {
  it('only invites visitors on browsing pages', () => {
    expect(canInviteRegistration('/about', null, 100)).toBe(true);
    for (const route of ['/register', '/login', '/booking', '/q/token/menu', '/feedback/food', '/profile']) {
      expect(canInviteRegistration(route, null, 100)).toBe(false);
    }
  });
  it('respects dismissal for seven days and ignores corrupt timestamps', () => {
    expect(canInviteRegistration('/', '100', 101)).toBe(false);
    expect(canInviteRegistration('/', '100', 100 + INVITATION_COOLDOWN)).toBe(true);
    expect(canInviteRegistration('/', 'broken', 100)).toBe(true);
    expect(canInviteRegistration('/', 'Infinity', 100)).toBe(true);
  });
});
