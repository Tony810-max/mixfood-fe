
import { useUiText } from '@/contexts/LanguageContext';
import { ProtectedRoute } from "@/components/auth";
import { BlockedUserToast } from "@/components/common/BlockedUserToast";
import ErrorBoundary from "@/components/common/ErrorBoundary";
import RouteProgress from "@/components/common/RouteProgress";
import RouteMeta from "@/components/seo/RouteMeta";
import SupportChatbot from "@/components/common/SupportChatbot";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/contexts/AuthContext";
import RegistrationInvitation from '@/components/auth/RegistrationInvitation';
import { LanguageProvider } from "@/contexts/LanguageContext";
import { TableSessionProvider } from "@/contexts/TableSessionContext";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { lazy, Suspense, useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ROUTES } from "./utils/const.ts";

declare global {
  interface Window {
    gtag?: (command: string, eventName: string, parameters?: Record<string, string>) => void;
  }
}

const Index = lazy(() => import("./pages/Index.tsx"));
const OnlineOrderPage = lazy(() => import("./pages/OnlineOrder/index.tsx"));
const Booking = lazy(() => import("./pages/Booking/index.tsx"));
const BookingSuccess = lazy(() => import("./pages/BookingSuccess/index.tsx"));
const CareersPage = lazy(() => import("./pages/Careers/index.tsx"));
const AboutPage = lazy(() => import("./pages/About/index.tsx"));
const FeedbackPage = lazy(() => import('./pages/Feedback/index.tsx'));
const PrivacyTermsPage = lazy(() => import("./pages/PrivacyTerms/index.tsx"));
const LoginPage = lazy(() => import("./pages/Auth/Login/index.tsx"));
const RegisterPage = lazy(() => import("./pages/Auth/Register/index.tsx"));
const ForgotPasswordPage = lazy(() => import("./pages/Auth/ForgotPassword/index.tsx"));
const ProfilePage = lazy(() => import("./pages/Profile/index.tsx"));
const NotFound = lazy(() => import("./pages/NotFound.tsx"));
const TableOrderPage = lazy(() => import("./pages/TableOrder/index.tsx"));
const TableOrderLayout = lazy(() => import("./pages/TableOrder/Layout.tsx"));
const TableMenuPage = lazy(() => import("./pages/TableOrder/MenuPage.tsx"));
const TableOrdersPage = lazy(() => import("./pages/TableOrder/OrdersPage.tsx"));
const TableChatPage = lazy(() => import("./pages/TableOrder/ChatPage.tsx"));
const TableBillPage = lazy(() => import("./pages/TableOrder/BillPage.tsx"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false },
    mutations: { retry: false },
  },
});

const RouteFallback = () => { const ui = useUiText(); return (
  <div className="flex min-h-[60vh] items-center justify-center" role="status" aria-live="polite">
    <div className="flex items-center gap-3 rounded-xl border border-border bg-card px-5 py-3 text-sm text-muted-foreground shadow-layered">
      <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      {ui("Đang tải nội dung…") } </div>
  </div>
); };

/** Keep page navigation predictable, including when moving between long menu sections. */
const ScrollToTop = () => {
  const { hash, pathname } = useLocation();

  useEffect(() => {
    if (hash) {
      requestAnimationFrame(() => document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' }));
      return;
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [hash, pathname]);

  return null;
};

/**
 * Legacy /dat-mon and /thuc-don now live on the merged menu page.
 * Forward search, hash and router state (reorder prefill) so old links
 * and bookmarks keep working; the cart itself is in localStorage.
 */
const MergedMenuRedirect = () => {
  const { search, hash, state } = useLocation();
  return <Navigate to={{ pathname: ROUTES.MENU, search, hash }} state={state} replace />;
};

/** Sends a page view whenever this single-page application changes route. */
const GoogleAnalyticsPageViews = () => {
  const { pathname, search } = useLocation();

  useEffect(() => {
    window.gtag?.("event", "page_view", {
      page_location: window.location.href,
      page_path: `${pathname}${search}`,
      page_title: document.title,
    });
  }, [pathname, search]);

  return null;
};

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <TableSessionProvider>
        <AuthProvider>
          <LanguageProvider>
            <TooltipProvider>
            <MotionConfig reducedMotion="never">
              <Sonner richColors position="top-center" />
              <BlockedUserToast />
              <BrowserRouter>
                <ScrollToTop />
                <GoogleAnalyticsPageViews />
                <RouteProgress />
                <RouteMeta />
                <SupportChatbot />
                <RegistrationInvitation />
                <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* QR Table Ordering — no auth required */}
                    <Route path="/q/:token" element={<TableOrderPage />}>
                      <Route index element={<Navigate to="menu" replace />} />
                      <Route element={<TableOrderLayout />}>
                        <Route path="menu" element={<TableMenuPage />} />
                        <Route path="orders" element={<TableOrdersPage />} />
                        <Route path="chat" element={<TableChatPage />} />
                        <Route path="bill" element={<TableBillPage />} />
                      </Route>
                    </Route>
                    <Route path={ROUTES.HOME} element={<Index />} />
                    {/* Merged menu + online ordering (dev) on the main UI */}
                    <Route path={ROUTES.MENU} element={<OnlineOrderPage />} />
                    <Route path="/dat-mon" element={<MergedMenuRedirect />} />
                    <Route path="/thuc-don" element={<MergedMenuRedirect />} />
                    <Route path={ROUTES.BOOKING} element={<Booking />} />
                    <Route path={ROUTES.BOOKING_SUCCESS} element={<BookingSuccess />} />
                    <Route path={ROUTES.CAREERS} element={<CareersPage />} />
                    <Route path={ROUTES.ABOUT} element={<AboutPage />} />
                    <Route path={ROUTES.FEEDBACK_WEBSITE} element={<FeedbackPage key="website" category="WEBSITE" />} />
                    <Route path={ROUTES.FEEDBACK_FOOD} element={<FeedbackPage key="food" category="FOOD" />} />
                    <Route path={ROUTES.PRIVACY_TERMS} element={<PrivacyTermsPage />} />
                    <Route path={ROUTES.PRIVACY} element={<Navigate to={ROUTES.PRIVACY_TERMS} replace />} />
                    <Route path={ROUTES.TERMS} element={<Navigate to={ROUTES.PRIVACY_TERMS} replace />} />
                    <Route path="/careers/:slug" element={<CareersPage />} />
                    <Route path="/tuyen-dung" element={<Navigate to={ROUTES.CAREERS} replace />} />
                    <Route
                      path={ROUTES.PROFILE}
                      element={<ProtectedRoute requireAuth><ProfilePage /></ProtectedRoute>}
                    />
                    <Route path={ROUTES.RESERVATIONS} element={<Navigate to={`${ROUTES.PROFILE}?section=reservations`} replace />} />
                    <Route
                      path={ROUTES.AUTH.LOGIN}
                      element={<ProtectedRoute requireAuth={false}><LoginPage /></ProtectedRoute>}
                    />
                    <Route
                      path={ROUTES.AUTH.REGISTER}
                      element={<ProtectedRoute requireAuth={false}><RegisterPage /></ProtectedRoute>}
                    />
                    <Route path={ROUTES.AUTH.FORGOT_PASSWORD} element={<ForgotPasswordPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </BrowserRouter>
            </MotionConfig>
            </TooltipProvider>
          </LanguageProvider>
        </AuthProvider>
      </TableSessionProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
