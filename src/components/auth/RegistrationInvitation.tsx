import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, BellRing, CalendarCheck, UserRound } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useUiText } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ROUTES } from '@/utils/const';
import heroDish from '@/assets/hero-dish.jpg';
import { canInviteRegistration, INVITATION_DELAY, INVITATION_STORAGE_KEY } from './registration-invitation';

const BENEFITS = [
  { icon: UserRound, text: 'Your profile, saved for next time' },
  { icon: CalendarCheck, text: 'All your reservations in one place' },
  { icon: BellRing, text: 'Booking updates by email' },
] as const;

export default function RegistrationInvitation() {
  const { pathname } = useLocation();
  const { isAuthenticated, isLoading } = useAuth();
  const ui = useUiText();
  const [open, setOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const dismissed = useRef(false);
  const shown = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);

  function dismiss() {
    dismissed.current = true;
    setOpen(false);
    try { localStorage.setItem(INVITATION_STORAGE_KEY, String(Date.now())); } catch { /* Session memory still prevents repeated invitations. */ }
  }

  useEffect(() => {
    // Once shown, keep it open across browsing pages instead of closing
    // and reappearing after another delay.
    if (shown.current && !dismissed.current) {
      setOpen(!isAuthenticated && canInviteRegistration(pathname, null, Date.now()));
      return;
    }
    setOpen(false);
    let stored: string | null = null;
    try { stored = localStorage.getItem(INVITATION_STORAGE_KEY); } catch { /* Storage may be unavailable in private browsing. */ }
    if (isAuthenticated || isLoading || dismissed.current || !canInviteRegistration(pathname, stored, Date.now())) return;
    const show = () => {
      if (document.visibilityState !== 'visible' || document.querySelector('[role="dialog"], [role="alertdialog"], [data-state="open"][role="menu"]') || document.activeElement?.closest('input, textarea, select, [contenteditable="true"]')) return false;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      shown.current = true;
      setOpen(true);
      return true;
    };
    let retry: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      if (!show()) retry = setInterval(() => { if (show()) clearInterval(retry); }, 5000);
    }, INVITATION_DELAY);
    return () => { clearTimeout(timeout); clearInterval(retry); };
  }, [pathname, isAuthenticated, isLoading]);

  return <Dialog open={open && !isAuthenticated} onOpenChange={(value) => { if (!value) dismiss(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-md gap-0 overflow-hidden rounded-3xl p-0 sm:rounded-3xl [&>button]:bg-white/90 [&>button]:opacity-100 [&>button]:shadow-md" onCloseAutoFocus={(event) => { event.preventDefault(); previousFocus.current?.focus(); }}>
      {!imageFailed && (
        <img src={heroDish} alt={ui('Tom Yum at Mix Food')} width={800} height={1067} onError={() => setImageFailed(true)} className="h-44 w-full bg-secondary object-cover object-[center_60%] sm:h-52" />
      )}
      <div className="flex flex-col gap-4 p-6 sm:p-7">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brass-strong">Mix Food</p>
          <DialogTitle className="mt-2 text-balance text-2xl font-semibold leading-snug sm:text-3xl">{ui('Your next meal starts here.')}</DialogTitle>
          <DialogDescription className="mt-2 text-base leading-7">{ui('Create an account to keep your profile and table reservations in one place.')}</DialogDescription>
        </div>
        <ul className="space-y-2.5">
          {BENEFITS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 text-sm">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><Icon className="h-4 w-4" aria-hidden="true" /></span>
              {ui(text)}
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-2">
          <Button asChild className="min-h-12 w-full text-base"><Link to={ROUTES.AUTH.REGISTER} onClick={dismiss}>{ui('Create my account')}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
          <Button variant="ghost" onClick={dismiss} className="min-h-11 w-full">{ui('Maybe later')}</Button>
          <p className="text-center text-sm text-muted-foreground">{ui('Already have an account?')} <Link className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4" to={ROUTES.AUTH.LOGIN} onClick={dismiss}>{ui('Sign in')}</Link></p>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}
