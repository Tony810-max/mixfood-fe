/**
 * "Đơn của tôi" — order history for guests and logged-in customers.
 *
 * Guests: orders saved on this device (localStorage `mixfoodOrderHistory`)
 * are listed; each order's live status is refreshed via
 * POST /online-orders/lookup { code, phone }.
 * Logged in: GET /online-orders/my is merged in (badged "Tài khoản"),
 * and any guest orders still on this device are claimed into the
 * account via POST /online-orders/claim, then the list is refreshed.
 *
 * Reorder fills the cart with dishes that are still orderable; dishes
 * that left the menu are skipped and named in a notice.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatCurrency } from "@fatdevcon/precisekit/formatter";
import { formatInTimeZone } from "@fatdevcon/precisekit/timezone";
import { Link, useNavigate } from "react-router-dom";
import {
  Bike,
  ChevronDown,
  History,
  Loader2,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Store,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMenu } from "@/hooks/api/useMenu";
import {
  clearOrderHistory,
  loadOrderHistory,
  onlineOrderService,
  removeOrdersFromHistory,
  type OrderHistoryEntry,
  type StoredOrderHistoryEntry,
} from "@/services/online-order.service";
import { ROUTES } from "@/utils/const";

const CART_STORAGE_KEY = "mixfood.online-order-cart.v1";
const MAX_QUANTITY = 99;
/** Auto-refresh statuses for this many most-recent guest orders on mount. */
const AUTO_REFRESH_LIMIT = 10;

export interface ReorderLine {
  productId: number;
  nameVn: string;
  nameEn: string;
  price: number;
  image: string | null;
  quantity: number;
  note: string;
}

interface OrderHistorySectionProps {
  /**
   * Fill the cart on the order page. When omitted (e.g. Profile), the
   * cart is merged into localStorage and we navigate to /dat-mon.
   */
  onReorder?: (lines: ReorderLine[], order: OrderHistoryEntry, skipped: string[]) => void;
  /** Show a "order now" CTA in the empty state (Profile). */
  showOrderCta?: boolean;
}

const formatVnd = (value: number) => formatCurrency(value, "VND", "vi-VN");

const STATUS_LABELS: Record<string, { vi: string; en: string; className: string }> = {
  PENDING: { vi: "Chờ xác nhận", en: "Pending confirmation", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" },
  CONFIRMED: { vi: "Đã xác nhận", en: "Confirmed", className: "bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200" },
  PREPARING: { vi: "Đang làm món", en: "Preparing", className: "bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200" },
  READY: { vi: "Sẵn sàng", en: "Ready", className: "bg-teal-100 text-teal-800 dark:bg-teal-900/40 dark:text-teal-200" },
  DELIVERING: { vi: "Đang giao", en: "Delivering", className: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900/40 dark:text-indigo-200" },
  COMPLETED: { vi: "Hoàn thành", en: "Completed", className: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200" },
  CANCELLED: { vi: "Đã huỷ", en: "Cancelled", className: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-200" },
};

const OrderHistorySection = ({ onReorder, showOrderCta = false }: OrderHistorySectionProps) => {
  const { lang } = useLanguage();
  const vn = lang === "vn";
  const s = useCallback((vi: string, en: string) => (vn ? vi : en), [vn]);
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { data: categories, isLoading: menuLoading } = useMenu();
  const navigate = useNavigate();

  const [guestEntries, setGuestEntries] = useState<StoredOrderHistoryEntry[]>(loadOrderHistory);
  const [accountOrders, setAccountOrders] = useState<OrderHistoryEntry[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [accountError, setAccountError] = useState(false);
  /** Fresh server data for guest orders, keyed by order code. */
  const [lookupResults, setLookupResults] = useState<Record<string, OrderHistoryEntry>>({});
  const [refreshingCodes, setRefreshingCodes] = useState<Set<string>>(new Set());
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [expandedCode, setExpandedCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirmingClear, setConfirmingClear] = useState(false);

  const menuById = useMemo(() => {
    const map = new Map<number, { nameVn: string; nameEn: string; price: number; image: string | null }>();
    (categories ?? []).forEach((category) =>
      category.items.forEach((item) => {
        if (item.price > 0) {
          map.set(item.id, {
            nameVn: item.name.vn || item.name.en,
            nameEn: item.name.en || item.name.vn,
            price: item.price,
            image: item.image,
          });
        }
      }),
    );
    return map;
  }, [categories]);

  const orders = useMemo<OrderHistoryEntry[]>(() => {
    const accountCodes = new Set(accountOrders.map((order) => order.code));
    const guestOrders: OrderHistoryEntry[] = guestEntries
      .filter((entry) => !accountCodes.has(entry.code))
      .map((entry) => {
        const fresh = lookupResults[entry.code];
        return {
          ...entry,
          source: "guest" as const,
          status: fresh?.status,
          total: fresh?.total ?? entry.total,
          items: fresh?.items?.length ? fresh.items : entry.items,
        };
      });
    return [...accountOrders, ...guestOrders].sort(
      (a, b) => +new Date(b.createdAt) - +new Date(a.createdAt),
    );
  }, [accountOrders, guestEntries, lookupResults]);

  const fetchAccountOrders = useCallback(async (): Promise<OrderHistoryEntry[]> => {
    setAccountLoading(true);
    try {
      const mine = await onlineOrderService.getMyOrders();
      setAccountOrders(mine);
      setAccountError(false);
      return mine;
    } catch {
      setAccountError(true);
      return [];
    } finally {
      setAccountLoading(false);
    }
  }, []);

  // Logged in: load account orders, claim guest orders from this device
  // into the account, then refresh. Runs once per user on mount (the
  // "refresh" button re-runs it with force, so a failed claim can retry).
  const syncStartedForRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);

  const syncAccountOrders = useCallback(
    async (force = false) => {
      if (!isAuthenticated || !user || syncInFlightRef.current) return;
      syncInFlightRef.current = true;
      try {
        const mine = await fetchAccountOrders();
        const accountCodes = new Set(mine.map((order) => order.code));
        const toClaim = loadOrderHistory().filter((entry) => !accountCodes.has(entry.code));
        if (toClaim.length === 0) return;
        setClaiming(true);
        const claimed: string[] = [];
        for (const entry of toClaim) {
          try {
            await onlineOrderService.claimOrder(entry.code, entry.phone);
            claimed.push(entry.code);
            // Drop it from this device right away, even if we unmount
            // before the whole batch finishes.
            removeOrdersFromHistory([entry.code]);
          } catch {
            // Keep it as a guest order on this device (e.g. phone
            // mismatch or it already belongs to another account).
          }
        }
        setClaiming(false);
        if (claimed.length > 0) {
          setGuestEntries(loadOrderHistory());
          setNotice({
            kind: "success",
            text: s(
              `Đã đồng bộ ${claimed.length} đơn trên máy này vào tài khoản của bạn.`,
              `Synced ${claimed.length} order(s) from this device into your account.`,
            ),
          });
          await fetchAccountOrders();
        } else if (force) {
          setNotice({
            kind: "error",
            text: s(
              "Chưa đồng bộ được đơn trên máy này vào tài khoản. Đơn vẫn hiển thị bên dưới.",
              "Could not sync orders from this device into your account yet. They are still shown below.",
            ),
          });
        }
      } finally {
        syncInFlightRef.current = false;
        setClaiming(false);
      }
    },
    [fetchAccountOrders, isAuthenticated, s, user],
  );

  useEffect(() => {
    if (authLoading || !isAuthenticated || !user) return;
    if (syncStartedForRef.current === user.id) return;
    syncStartedForRef.current = user.id;
    void syncAccountOrders();
  }, [authLoading, isAuthenticated, syncAccountOrders, user]);

  const refreshStatus = useCallback(
    async (order: OrderHistoryEntry): Promise<boolean> => {
      setRefreshingCodes((prev) => new Set(prev).add(order.code));
      try {
        const fresh = await onlineOrderService.lookupOrder(order.code, order.phone);
        if (fresh) {
          setLookupResults((prev) => ({ ...prev, [order.code]: fresh }));
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        setRefreshingCodes((prev) => {
          const next = new Set(prev);
          next.delete(order.code);
          return next;
        });
      }
    },
    [],
  );

  // Auto-refresh the most recent guest orders once when they first show.
  const autoRefreshedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const pending = orders
      .filter((order) => order.source === "guest" && !autoRefreshedRef.current.has(order.code))
      .slice(0, AUTO_REFRESH_LIMIT);
    if (pending.length === 0) return;
    pending.forEach((order) => autoRefreshedRef.current.add(order.code));
    void Promise.allSettled(pending.map((order) => refreshStatus(order)));
  }, [orders, refreshStatus]);

  const refreshAll = async () => {
    if (refreshingAll) return;
    setRefreshingAll(true);
    setNotice(null);
    try {
      if (isAuthenticated) await syncAccountOrders(true);
      const guestOrders = orders.filter((order) => order.source === "guest");
      let failed = 0;
      for (const order of guestOrders) {
        if (!(await refreshStatus(order))) failed += 1;
      }
      if (failed > 0) {
        setNotice({
          kind: "error",
          text: s(
            `Chưa cập nhật được trạng thái của ${failed} đơn. Vui lòng thử lại sau.`,
            `Could not refresh ${failed} order(s). Please try again later.`,
          ),
        });
      }
    } finally {
      setRefreshingAll(false);
    }
  };

  const handleRefreshOne = async (order: OrderHistoryEntry) => {
    setNotice(null);
    const ok = await refreshStatus(order);
    if (!ok) {
      setNotice({
        kind: "error",
        text: s(
          `Chưa tra được trạng thái đơn ${order.code}. Kiểm tra lại kết nối rồi thử lại nhé.`,
          `Could not look up order ${order.code}. Check your connection and try again.`,
        ),
      });
    }
  };

  const handleReorder = (order: OrderHistoryEntry) => {
    setNotice(null);
    if (menuLoading) {
      setNotice({
        kind: "error",
        text: s("Thực đơn đang tải, vui lòng thử lại sau giây lát.", "The menu is still loading, please try again in a moment."),
      });
      return;
    }
    const lines: ReorderLine[] = [];
    const skipped: string[] = [];
    order.items.forEach((item) => {
      const dish = item.productId !== null ? menuById.get(item.productId) : undefined;
      const displayName = (vn ? item.nameVn : item.nameEn) || item.name;
      if (!dish || item.productId === null) {
        skipped.push(displayName || s("Món đã ngừng bán", "Unavailable dish"));
        return;
      }
      lines.push({
        productId: item.productId,
        nameVn: dish.nameVn,
        nameEn: dish.nameEn,
        price: dish.price,
        image: dish.image,
        quantity: Math.min(MAX_QUANTITY, item.quantity),
        note: item.note ?? "",
      });
    });

    if (lines.length === 0) {
      setNotice({
        kind: "error",
        text: s(
          "Các món trong đơn này hiện không còn phục vụ. Bạn chọn món khác trong thực đơn nhé.",
          "The dishes in this order are no longer available. Please pick something else from the menu.",
        ),
      });
      return;
    }

    const skippedNote = skipped.length
      ? s(
          ` Đã bỏ qua ${skipped.length} món không còn phục vụ: ${skipped.join(", ")}.`,
          ` Skipped ${skipped.length} unavailable dish(es): ${skipped.join(", ")}.`,
        )
      : "";
    const addedNote = s(
      `Đã thêm ${lines.length} món từ đơn ${order.code} vào giỏ.${skippedNote}`,
      `Added ${lines.length} dish(es) from order ${order.code} to your cart.${skippedNote}`,
    );

    if (onReorder) {
      onReorder(lines, order, skipped);
      setNotice({ kind: "success", text: addedNote });
      return;
    }

    // Profile / elsewhere: merge into the stored cart, then go order.
    try {
      const stored = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]") as unknown;
      const cart: ReorderLine[] = Array.isArray(stored)
        ? (stored as ReorderLine[]).filter(
            (line) => line && typeof line.productId === "number" && line.quantity > 0,
          )
        : [];
      lines.forEach((line) => {
        const existing = cart.find((item) => item.productId === line.productId);
        if (existing) {
          existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + line.quantity);
          if (!existing.note) existing.note = line.note;
        } else {
          cart.push({ ...line });
        }
      });
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage blocked: still navigate; the order page starts empty.
    }
    navigate(ROUTES.ONLINE_ORDER, {
      state: {
        reorderNotice: addedNote,
        customerName: order.name,
        phone: order.phone,
        fulfillment: order.fulfillment,
      },
    });
  };

  const handleClearHistory = () => {
    clearOrderHistory();
    setGuestEntries([]);
    setLookupResults({});
    setConfirmingClear(false);
    setNotice({
      kind: "success",
      text: s(
        "Đã xoá lịch sử đơn trên máy này. Đơn trong tài khoản (nếu có) vẫn được giữ nguyên.",
        "Cleared the order history on this device. Account orders (if any) are kept.",
      ),
    });
  };

  const formatDate = (iso: string) => {
    const date = new Date(iso);
    if (Number.isNaN(+date)) return "";
    return formatInTimeZone(
      date,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
      vn ? "vi-VN" : "en-GB",
      { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" },
    );
  };

  const statusBadge = (order: OrderHistoryEntry) => {
    const meta = order.status ? STATUS_LABELS[order.status.toUpperCase()] : undefined;
    if (!meta) {
      return (
        <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
          {refreshingCodes.has(order.code)
            ? s("Đang cập nhật…", "Updating…")
            : s("Chưa cập nhật trạng thái", "Status not refreshed")}
        </span>
      );
    }
    return (
      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${meta.className}`}>
        {vn ? meta.vi : meta.en}
      </span>
    );
  };

  const isBusy = refreshingAll || claiming || accountLoading;

  return (
    <section id="lich-su-don" aria-label={s("Lịch sử đặt món", "Order history")} className="scroll-mt-32">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="flex items-center gap-2 font-serif text-2xl font-semibold md:text-3xl">
          <History className="h-6 w-6 text-primary" />
          {s("Đơn của tôi", "My orders")}
          {orders.length > 0 && (
            <span className="text-sm font-normal text-muted-foreground">({orders.length})</span>
          )}
        </h2>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {orders.length > 0 && (
            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={isBusy}
              className="flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-medium transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {s("Làm mới trạng thái", "Refresh status")}
            </button>
          )}
          {guestEntries.length > 0 &&
            (confirmingClear ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">
                  {s("Xoá lịch sử trên máy này?", "Clear history on this device?")}
                </span>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="min-h-10 rounded-full bg-destructive px-4 font-semibold text-white transition hover:opacity-90"
                >
                  {s("Xoá", "Clear")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(false)}
                  className="min-h-10 rounded-full border border-border bg-card px-4 font-medium transition hover:border-primary"
                >
                  {s("Giữ lại", "Keep")}
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingClear(true)}
                className="flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-sm font-medium text-muted-foreground transition hover:border-destructive hover:text-destructive"
              >
                <Trash2 className="h-4 w-4" />
                {s("Xoá lịch sử", "Clear history")}
              </button>
            ))}
        </div>
      </div>

      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
        {isAuthenticated
          ? s(
              "Đơn gắn với tài khoản của bạn và đơn đặt trên máy này đều hiển thị tại đây. Đơn khách trên máy này sẽ tự đồng bộ vào tài khoản.",
              "Orders linked to your account and orders placed on this device show up here. Guest orders on this device sync into your account automatically.",
            )
          : s(
              "Đơn bạn đặt trên máy này được lưu tại đây để xem trạng thái và đặt lại nhanh. Đăng nhập để đồng bộ đơn vào tài khoản.",
              "Orders you place on this device are saved here so you can check status and reorder quickly. Log in to sync them into your account.",
            )}
      </p>

      {claiming && (
        <p role="status" className="mt-4 flex items-center gap-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          {s("Đang đồng bộ đơn trên máy này vào tài khoản…", "Syncing orders from this device into your account…")}
        </p>
      )}
      {accountError && isAuthenticated && (
        <p role="alert" className="mt-4 rounded-2xl border border-amber-300/60 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
          {s(
            "Chưa tải được đơn trong tài khoản. Đơn trên máy này vẫn hiển thị bên dưới — bấm “Làm mới trạng thái” để thử lại.",
            "Could not load your account orders. Orders on this device are still shown below — tap “Refresh status” to retry.",
          )}
        </p>
      )}
      {notice && (
        <p
          role={notice.kind === "error" ? "alert" : "status"}
          className={`mt-4 rounded-2xl border px-4 py-3 text-sm leading-6 ${
            notice.kind === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-emerald-300/60 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
          }`}
        >
          {notice.text}
        </p>
      )}

      {accountLoading && orders.length === 0 ? (
        <div role="status" className="mt-6 space-y-3" aria-label={s("Đang tải lịch sử đơn…", "Loading order history…")}>
          {Array.from({ length: 3 }, (_, index) => (
            <div key={index} aria-hidden="true" className="h-24 animate-pulse rounded-3xl border border-border/70 bg-card" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="mt-6 rounded-3xl border border-dashed border-border bg-card px-5 py-14 text-center">
          <ReceiptText className="mx-auto h-12 w-12 text-primary/70" />
          <p className="mt-4 font-serif text-xl font-semibold">
            {s("Bạn chưa có đơn nào", "No orders yet")}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
            {s(
              "Khi bạn đặt món, đơn sẽ xuất hiện tại đây để bạn theo dõi trạng thái và đặt lại chỉ với một chạm.",
              "When you place an order, it will appear here so you can track its status and reorder in one tap.",
            )}
          </p>
          {showOrderCta && (
            <Link
              to={ROUTES.ONLINE_ORDER}
              className="mx-auto mt-6 flex min-h-11 w-fit items-center rounded-full bg-primary-gradient px-6 text-sm font-semibold text-white shadow-layered transition hover:opacity-95"
            >
              {s("Đặt món ngay", "Order now")}
            </Link>
          )}
        </div>
      ) : (
        <ul className="mt-6 space-y-3">
          {orders.map((order) => {
            const expanded = expandedCode === order.code;
            const itemCount = order.items.reduce((total, item) => total + item.quantity, 0);
            const refreshing = refreshingCodes.has(order.code);
            return (
              <li key={`${order.source}-${order.code}`} className="rounded-3xl border border-border/70 bg-card shadow-layered">
                <div className="flex flex-wrap items-start gap-3 px-4 py-4 sm:px-5">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-bold tracking-wide">{order.code}</span>
                      {statusBadge(order)}
                      {order.source === "account" ? (
                        <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary">
                          <UserCheck className="h-3 w-3" />
                          {s("Tài khoản", "Account")}
                        </span>
                      ) : (
                        <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                          {s("Trên máy này", "This device")}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground sm:text-sm">
                      <span>{formatDate(order.createdAt)}</span>
                      <span className="flex items-center gap-1">
                        {order.fulfillment === "DELIVERY" ? <Bike className="h-3.5 w-3.5" /> : <Store className="h-3.5 w-3.5" />}
                        {order.fulfillment === "DELIVERY" ? s("Giao hàng COD", "Delivery (COD)") : s("Tới lấy", "Pick up")}
                      </span>
                      <span>{s(`${itemCount} món`, `${itemCount} item(s)`)}</span>
                    </p>
                    {order.items.length > 0 && (
                      <p className="mt-1 truncate text-sm text-muted-foreground">
                        {order.items
                          .map((item) => `${item.quantity}× ${(vn ? item.nameVn : item.nameEn) || item.name}`)
                          .join(" · ")}
                      </p>
                    )}
                  </div>
                  <p className="text-base font-bold text-primary">{formatVnd(order.total)}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 px-4 py-3 sm:px-5">
                  <button
                    type="button"
                    onClick={() => handleReorder(order)}
                    className="flex min-h-10 items-center gap-1.5 rounded-full bg-primary-gradient px-4 text-sm font-semibold text-white transition hover:opacity-95"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {s("Đặt lại", "Reorder")}
                  </button>
                  {order.source === "guest" && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshOne(order)}
                      disabled={refreshing}
                      className="flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-background px-4 text-sm font-medium transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                      {s("Cập nhật trạng thái", "Refresh status")}
                    </button>
                  )}
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedCode(expanded ? null : order.code)}
                    className="ml-auto flex min-h-10 items-center gap-1 rounded-full px-3 text-sm font-medium text-muted-foreground transition hover:text-primary"
                  >
                    {expanded ? s("Thu gọn", "Hide details") : s("Chi tiết", "Details")}
                    <ChevronDown className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
                  </button>
                </div>

                {expanded && (
                  <div className="border-t border-border/60 px-4 py-4 sm:px-5">
                    <ul className="divide-y divide-border/60">
                      {order.items.map((item, index) => (
                        <li key={`${order.code}-${item.productId ?? index}`} className="flex items-start gap-3 py-2.5 text-sm">
                          <span className="min-w-0 flex-1">
                            <span className="font-medium">
                              {item.quantity}× {(vn ? item.nameVn : item.nameEn) || item.name}
                            </span>
                            {item.note && (
                              <span className="block text-xs leading-5 text-muted-foreground">
                                {s("Ghi chú", "Note")}: {item.note}
                              </span>
                            )}
                          </span>
                          <span className="font-semibold">{formatVnd(item.price * item.quantity)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 space-y-1 border-t border-border/60 pt-3 text-sm text-muted-foreground">
                      {order.name && (
                        <p>
                          {s("Người đặt", "Ordered by")}: <span className="font-medium text-foreground">{order.name}</span>
                          {order.phone ? ` · ${order.phone}` : ""}
                        </p>
                      )}
                      <p className="flex justify-between text-base">
                        <span className="font-medium text-foreground">{s("Tổng cộng", "Total")}</span>
                        <span className="font-bold text-primary">{formatVnd(order.total)}</span>
                      </p>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!isAuthenticated && !authLoading && guestEntries.length > 0 && (
        <p className="mt-5 text-sm text-muted-foreground">
          <Link to={ROUTES.AUTH.LOGIN} className="font-semibold text-primary underline-offset-4 hover:underline">
            {s("Đăng nhập", "Log in")}
          </Link>{" "}
          {s(
            "để đồng bộ các đơn trên máy này vào tài khoản và xem lại ở bất cứ đâu.",
            "to sync orders from this device into your account and see them anywhere.",
          )}
        </p>
      )}
    </section>
  );
};

export default OrderHistorySection;
