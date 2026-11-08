import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useUiText } from '@/contexts/LanguageContext';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { ROUTES } from '@/utils/const';
import { canInviteRegistration, INVITATION_DELAY, INVITATION_STORAGE_KEY } from './registration-invitation';

export default function RegistrationInvitation() {
  const { pathname } = useLocation();
  const { isAuthenticated, isLoading } = useAuth();
  const ui = useUiText();
  const [open, setOpen] = useState(false);
  const dismissed = useRef(false);
  const browsingStartedAt = useRef<number | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  function dismiss() {
    dismissed.current = true;
    setOpen(false);
    try { localStorage.setItem(INVITATION_STORAGE_KEY, String(Date.now())); } catch { /* Session memory still prevents repeated invitations. */ }
  }

  useEffect(() => {
    setOpen(false);
    let stored: string | null = null;
    try { stored = localStorage.getItem(INVITATION_STORAGE_KEY); } catch { /* Storage may be unavailable in private browsing. */ }
    if (isAuthenticated || isLoading || dismissed.current || !canInviteRegistration(pathname, stored, Date.now())) return;
    browsingStartedAt.current ??= Date.now();
    const remainingDelay = Math.max(0, INVITATION_DELAY - (Date.now() - browsingStartedAt.current));
    const show = () => {
      if (document.visibilityState !== 'visible' || document.querySelector('[role="dialog"], [role="alertdialog"], [data-state="open"][role="menu"]') || document.activeElement?.closest('input, textarea, select, [contenteditable="true"]')) return false;
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
      return true;
    };
    let retry: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      if (!show()) retry = setInterval(() => { if (show()) clearInterval(retry); }, 5000);
    }, remainingDelay);
    return () => { clearTimeout(timeout); clearInterval(retry); };
  }, [pathname, isAuthenticated, isLoading]);

  return <Dialog open={open && !isAuthenticated} onOpenChange={(value) => { if (!value) dismiss(); }}>
    <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] max-w-2xl overflow-y-auto p-0 sm:grid-cols-2" onCloseAutoFocus={(event) => { event.preventDefault(); previousFocus.current?.focus(); }}>
      <img src="/images/pad-thai.webp" alt={ui('Pad Thai at Mix Food')} width={800} height={1067} className="h-40 w-full object-cover object-bottom sm:h-full sm:min-h-96" />
      <div className="flex flex-col justify-center p-6 sm:py-10 sm:pl-0 sm:pr-8">
        <p className="mb-3 text-sm font-medium text-brass-strong">Mix Food</p>
        <DialogTitle className="text-3xl leading-tight text-primary">{ui('Your next meal starts here.')}</DialogTitle>
        <DialogDescription className="mt-4 text-base leading-7">{ui('Create an account to keep your profile and table reservations in one place.')}</DialogDescription>
        <Button asChild className="mt-7 min-h-11"><Link to={ROUTES.AUTH.REGISTER} onClick={dismiss}>{ui('Create my account')}<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link></Button>
        <Button variant="ghost" onClick={dismiss} className="mt-2 min-h-11">{ui('Maybe later')}</Button>
        <p className="mt-4 text-center text-sm text-muted-foreground">{ui('Already have an account?')} <Link className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4" to={ROUTES.AUTH.LOGIN} onClick={dismiss}>{ui('Sign in')}</Link></p>
      </div>
    </DialogContent>
  </Dialog>;
}
