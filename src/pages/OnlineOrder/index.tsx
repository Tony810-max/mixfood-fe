import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowUpRight,
  Bike,
  CheckCircle2,
  Info,
  Loader2,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Store,
  Trash2,
  X,
} from "lucide-react";
import Footer from "@/components/layout/Footer";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import OrderHistorySection, {
  type ReorderLine,
} from "@/components/order-history/OrderHistorySection";
import DeliveryAddressField from "@/components/order/DeliveryAddressField";
import Header from "@/components/layout/Header";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMenu } from "@/hooks/api/useMenu";
import {
  onlineOrderService,
  saveOrderToHistory,
  type CreateOnlineOrderPayload,
  type OnlineOrderFulfillment,
  type OnlineOrderResponse,
} from "@/services/online-order.service";
import { userService } from "@/services/user.service";
import type { MenuItem } from "@/types";
import { ROUTES } from "@/utils/const";

/** Canonical pickup address (shown to customers choosing "Tới lấy"). */
const PICKUP_ADDRESS = "K49 Nguyễn Văn Thoại, Sơn Trà, Đà Nẵng";
const CART_STORAGE_KEY = "mixfood.online-order-cart.v1";
const MAX_QUANTITY = 99;
/** Production branded placeholder shown when a dish has no real photo. */
const FALLBACK_IMAGE = "/image-blank.png";

interface CartLine {
  productId: number;
  nameVn: string;
  nameEn: string;
  price: number;
  image: string | null;
  quantity: number;
  note: string;
}

const formatVnd = (value: number) =>
  new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);

/** Diacritic-insensitive search, same approach as the Menu page. */
const normalizeSearch = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Vietnamese mobile numbers: 0xxxxxxxxx or +84xxxxxxxxx. Returns 0-form or null. */
const normalizeVnPhone = (raw: string): string | null => {
  const compact = raw.replace(/[\s.\-()]/g, "");
  const match = compact.match(/^(?:\+84|84|0)([35789]\d{8})$/);
  return match ? `0${match[1]}` : null;
};

const loadStoredCart = (): CartLine[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(CART_STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (line): line is CartLine =>
        typeof line === "object" &&
        line !== null &&
        typeof (line as CartLine).productId === "number" &&
        typeof (line as CartLine).price === "number" &&
        (line as CartLine).price > 0 &&
        typeof (line as CartLine).quantity === "number" &&
        (line as CartLine).quantity > 0,
    ).map((line) => ({
      productId: line.productId,
      nameVn: String(line.nameVn ?? ""),
      nameEn: String(line.nameEn ?? ""),
      price: line.price,
      image: typeof line.image === "string" ? line.image : null,
      quantity: Math.min(MAX_QUANTITY, Math.floor(line.quantity)),
      note: String(line.note ?? ""),
    }));
  } catch {
    return [];
  }
};

interface CheckoutForm {
  customerName: string;
  phone: string;
  email: string;
  fulfillment: OnlineOrderFulfillment;
  address: string;
  pickupTime: string;
  note: string;
}

const OnlineOrderPage = () => {
  const { lang } = useLanguage();
  const { user, setUser } = useAuth();
  const vn = lang === "vn";
  const s = (vi: string, en: string) => (vn ? vi : en);

  const { data: categories, isLoading, error, refetch } = useMenu();
  const location = useLocation();
  const reorderState = (location.state ?? {}) as {
    reorderNotice?: string;
    customerName?: string;
    phone?: string;
    fulfillment?: OnlineOrderFulfillment;
  };
  const [reorderNotice, setReorderNotice] = useState<string | null>(
    reorderState.reorderNotice ?? null,
  );
  const [searchParams] = useSearchParams();
  const requestedQuery = searchParams.get("q") ?? "";
  const [searchQuery, setSearchQuery] = useState(requestedQuery);
  useEffect(() => setSearchQuery(requestedQuery), [requestedQuery]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  /** Bring the first results back under the sticky header after filtering. */
  const scrollToResults = () => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    requestAnimationFrame(() => {
      resultsRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });
  };

  const handleCategoryChange = (value: string) => {
    setSelectedCategory(value || null);
    scrollToResults();
  };
  const [cart, setCart] = useState<CartLine[]>(loadStoredCart);
  const [detailDish, setDetailDish] = useState<{ item: MenuItem; categoryName: string } | null>(null);
  const [detailQuantity, setDetailQuantity] = useState(1);
  const [cartOpen, setCartOpen] = useState(false);
  const [form, setForm] = useState<CheckoutForm>({
    customerName: reorderState.customerName ?? "",
    phone: reorderState.phone ?? "",
    email: "",
    fulfillment: reorderState.fulfillment ?? "DELIVERY",
    address: "",
    pickupTime: "",
    note: "",
  });
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof CheckoutForm, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<OnlineOrderResponse | null>(null);
  const [placedEmail, setPlacedEmail] = useState("");
  const savedAddress = user?.address?.trim() ?? "";
  const [useSavedAddress, setUseSavedAddress] = useState(false);
  const [saveAddressToProfile, setSaveAddressToProfile] = useState(false);
  // Reuse the idempotency key when retrying the exact same order payload;
  // any change to the payload mints a fresh key.
  const idempotencyRef = useRef<{ key: string; fingerprint: string } | null>(null);

  // Prefill the confirmation email from the account, without
  // overwriting anything the customer typed themselves.
  const emailTouchedRef = useRef(false);
  useEffect(() => {
    if (user?.email && !emailTouchedRef.current) {
      setForm((prev) => (prev.email ? prev : { ...prev, email: user.email }));
    }
  }, [user?.email]);

  useEffect(() => {
    if (useSavedAddress && savedAddress) {
      setForm((prev) => ({ ...prev, address: savedAddress }));
    }
  }, [useSavedAddress, savedAddress]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Storage full/blocked: cart still works for this session.
    }
  }, [cart]);

  // Once the menu loads, refresh stored cart lines against it (current
  // name/price/image) and drop dishes that are no longer orderable.
  const menuSyncedRef = useRef(false);
  useEffect(() => {
    if (!categories || menuSyncedRef.current) return;
    menuSyncedRef.current = true;
    const byId = new Map<number, MenuItem>();
    categories.forEach((category) =>
      category.items.forEach((item) => {
        if (item.price > 0) byId.set(item.id, item);
      }),
    );
    if (byId.size === 0) return;
    setCart((prev) =>
      prev.flatMap((line) => {
        const item = byId.get(line.productId);
        if (!item) return [];
        return [{
          ...line,
          nameVn: item.name.vn || item.name.en,
          nameEn: item.name.en || item.name.vn,
          price: item.price,
          image: item.image,
        }];
      }),
    );
  }, [categories]);

  const orderableCategories = useMemo(
    () => (categories ?? []).filter((category) => category.items.length > 0),
    [categories],
  );

  const visibleCategories = useMemo(() => {
    const query = normalizeSearch(searchQuery);
    return orderableCategories
      .filter((category) => !selectedCategory || category.id === selectedCategory)
      .map((category) => ({
        ...category,
        items: category.items.filter(
          (item) =>
            !query ||
            normalizeSearch(item.name.vn).includes(query) ||
            normalizeSearch(item.name.en).includes(query),
        ),
      }))
      .filter((category) => category.items.length > 0);
  }, [orderableCategories, searchQuery, selectedCategory]);

  const cartCount = cart.reduce((total, line) => total + line.quantity, 0);
  const subtotal = cart.reduce((total, line) => total + line.price * line.quantity, 0);
  const quantityOf = (productId: number) =>
    cart.find((line) => line.productId === productId)?.quantity ?? 0;

  const addToCart = (item: MenuItem, quantity = 1) => {
    if (item.price <= 0) return;
    setCart((prev) => {
      const existing = prev.find((line) => line.productId === item.id);
      if (existing) {
        return prev.map((line) =>
          line.productId === item.id
            ? { ...line, quantity: Math.min(MAX_QUANTITY, line.quantity + quantity) }
            : line,
        );
      }
      return [
        ...prev,
        {
          productId: item.id,
          nameVn: item.name.vn || item.name.en,
          nameEn: item.name.en || item.name.vn,
          price: item.price,
          image: item.image,
          quantity: Math.min(MAX_QUANTITY, quantity),
          note: "",
        },
      ];
    });
  };

  const setQuantity = (productId: number, quantity: number) =>
    setCart((prev) =>
      quantity <= 0
        ? prev.filter((line) => line.productId !== productId)
        : prev.map((line) =>
            line.productId === productId
              ? { ...line, quantity: Math.min(MAX_QUANTITY, quantity) }
              : line,
          ),
    );

  const setLineNote = (productId: number, note: string) =>
    setCart((prev) => prev.map((line) => (line.productId === productId ? { ...line, note } : line)));

  /** Reorder from history: merge still-available dishes into the cart. */
  const handleReorder = (
    lines: ReorderLine[],
    order: { name: string; phone: string; fulfillment: OnlineOrderFulfillment },
  ) => {
    setCart((prev) => {
      const next = [...prev];
      lines.forEach((line) => {
        const existing = next.find((item) => item.productId === line.productId);
        if (existing) {
          const index = next.indexOf(existing);
          next[index] = {
            ...existing,
            quantity: Math.min(MAX_QUANTITY, existing.quantity + line.quantity),
            note: existing.note || line.note,
          };
        } else {
          next.push({ ...line });
        }
      });
      return next;
    });
    setForm((prev) => ({
      ...prev,
      customerName: prev.customerName || order.name,
      phone: prev.phone || order.phone,
      fulfillment: order.fulfillment,
    }));
    if (window.innerWidth < 1024) setCartOpen(true);
  };

  const updateForm = <K extends keyof CheckoutForm>(field: K, value: CheckoutForm[K]) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setFieldErrors((prev) => ({ ...prev, [field]: undefined }));
  };

  const validate = (): { phone: string } | null => {
    const errors: Partial<Record<keyof CheckoutForm, string>> = {};
    if (!form.customerName.trim()) {
      errors.customerName = s("Vui lòng nhập họ tên.", "Please enter your name.");
    }
    const phone = normalizeVnPhone(form.phone);
    if (!phone) {
      errors.phone = s(
        "Số điện thoại chưa đúng (ví dụ: 0905 473 728).",
        "Please enter a valid Vietnamese mobile number (e.g. 0905 473 728).",
      );
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) {
      errors.email = s(
        "Email chưa đúng định dạng (ví dụ: ban@email.com).",
        "Please enter a valid email address (e.g. you@email.com).",
      );
    }
    if (form.fulfillment === "DELIVERY" && !form.address.trim()) {
      errors.address = s(
        "Vui lòng chọn tỉnh/thành, phường/xã và nhập số nhà, đường.",
        "Please select province/city, ward/commune and enter house number, street.",
      );
    }
    if (form.fulfillment === "PICKUP" && form.pickupTime) {
      const when = new Date(form.pickupTime).getTime();
      if (Number.isNaN(when) || when < Date.now() - 5 * 60_000) {
        errors.pickupTime = s(
          "Thời gian lấy món cần ở tương lai.",
          "Pickup time needs to be in the future.",
        );
      }
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0 && phone ? { phone } : null;
  };

  const submitOrder = async () => {
    if (submitting || cart.length === 0) return;
    const valid = validate();
    if (!valid) return;

    const payload: CreateOnlineOrderPayload = {
      customerName: form.customerName.trim(),
      phone: valid.phone,
      ...(form.email.trim() ? { customerEmail: form.email.trim() } : {}),
      fulfillment: form.fulfillment,
      ...(form.fulfillment === "DELIVERY" ? { address: form.address.trim() } : {}),
      ...(form.fulfillment === "PICKUP" && form.pickupTime
        ? { pickupTime: new Date(form.pickupTime).toISOString() }
        : {}),
      ...(form.note.trim() ? { note: form.note.trim() } : {}),
      items: cart.map((line) => ({
        productId: line.productId,
        quantity: line.quantity,
        ...(line.note.trim() ? { note: line.note.trim() } : {}),
      })),
    };

    const fingerprint = JSON.stringify(payload);
    if (!idempotencyRef.current || idempotencyRef.current.fingerprint !== fingerprint) {
      idempotencyRef.current = { key: crypto.randomUUID(), fingerprint };
    }
    payload.idempotencyKey = idempotencyRef.current.key;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const order = await onlineOrderService.createOrder(payload);
      // Keep the order on this device so guests can track/reorder it
      // (and claim it into their account after logging in).
      saveOrderToHistory({
        code: order.code,
        phone: valid.phone,
        name: form.customerName.trim(),
        total: order.total,
        fulfillment: form.fulfillment,
        createdAt:
          typeof order.createdAt === "string" && order.createdAt
            ? order.createdAt
            : new Date().toISOString(),
        items: cart.map((line) => ({
          productId: line.productId,
          name: vn ? line.nameVn : line.nameEn,
          quantity: line.quantity,
          price: line.price,
          note: line.note.trim(),
        })),
      });
      if (user && saveAddressToProfile && form.fulfillment === "DELIVERY" && form.address.trim()) {
        userService
          .updateProfile({ address: form.address.trim() })
          .then((res) => setUser(res.user))
          .catch(() => undefined);
      }
      setPlacedOrder(order);
      setPlacedEmail(form.email.trim());
      setCart([]);
      setCartOpen(false);
      idempotencyRef.current = null;
      window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    } catch (err) {
      const message = err instanceof Error ? err.message : "";
      setSubmitError(
        message && !/network|failed|timeout/i.test(message)
          ? message
          : s(
              "Chưa gửi được đơn. Giỏ hàng của bạn vẫn được giữ nguyên — vui lòng thử lại, hoặc gọi 0905 473 728 để đặt món.",
              "We could not send your order. Your cart is kept as-is — please try again, or call 0905 473 728 to order.",
            ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass =
    "min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30";
  const labelClass = "block text-sm font-medium text-foreground";

  const renderCartPanel = (idPrefix: string) => (
    <div className="flex flex-col gap-5">
      <h2 className="flex items-center gap-2 font-serif text-xl font-semibold">
        <ShoppingBag className="h-5 w-5 text-primary" />
        {s("Giỏ hàng của bạn", "Your cart")}
        {cartCount > 0 && <span className="text-sm font-normal text-muted-foreground">({cartCount})</span>}
      </h2>

      {cart.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
          {s("Giỏ đang trống. Chọn món bạn thích rồi bấm “Thêm”.", "Your cart is empty. Pick a dish and tap “Add”.")}
        </p>
      ) : (
        <>
          <ul className="divide-y divide-border/70">
            {cart.map((line) => (
              <li key={line.productId} className="py-3">
                <div className="flex items-start gap-3">
                  <img
                    src={line.image || FALLBACK_IMAGE}
                    onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = FALLBACK_IMAGE; }}
                    alt=""
                    className="h-14 w-14 shrink-0 rounded-xl object-cover"
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{vn ? line.nameVn : line.nameEn}</p>
                    <p className="text-sm text-muted-foreground">{formatVnd(line.price)}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={s("Giảm số lượng", "Decrease quantity")}
                        onClick={() => setQuantity(line.productId, line.quantity - 1)}
                        className="grid h-8 w-8 place-items-center rounded-full border border-border bg-background transition hover:border-primary hover:text-primary"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="min-w-6 text-center text-sm font-semibold" aria-live="polite">{line.quantity}</span>
                      <button
                        type="button"
                        aria-label={s("Tăng số lượng", "Increase quantity")}
                        onClick={() => setQuantity(line.productId, line.quantity + 1)}
                        className="grid h-8 w-8 place-items-center rounded-full border border-border bg-background transition hover:border-primary hover:text-primary"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={s("Xoá món khỏi giỏ", "Remove from cart")}
                        onClick={() => setQuantity(line.productId, 0)}
                        className="ml-1 grid h-8 w-8 place-items-center rounded-full text-muted-foreground transition hover:text-destructive"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                      <span className="ml-auto text-sm font-semibold">{formatVnd(line.price * line.quantity)}</span>
                    </div>
                  </div>
                </div>
                <input
                  type="text"
                  value={line.note}
                  onChange={(event) => setLineNote(line.productId, event.target.value)}
                  placeholder={s("Ghi chú cho món (ít cay, không hành…)", "Note for this dish (less spicy, no onion…)")}
                  aria-label={s("Ghi chú cho món", "Note for this dish")}
                  className="mt-2 min-h-9 w-full rounded-lg border border-border/70 bg-background px-2.5 text-xs outline-none transition focus:border-primary"
                />
              </li>
            ))}
          </ul>

          <div className="space-y-1.5 border-t border-border pt-4 text-sm">
            <p className="flex justify-between">
              <span className="text-muted-foreground">{s("Tạm tính", "Subtotal")}</span>
              <span className="font-semibold">{formatVnd(subtotal)}</span>
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              {form.fulfillment === "DELIVERY"
                ? s(
                    "Phí giao hàng: nhân viên sẽ xác nhận qua điện thoại. Bạn thanh toán COD (tiền mặt/chuyển khoản) khi nhận món.",
                    "Delivery fee: staff will confirm by phone. Pay COD (cash/transfer) when your food arrives.",
                  )
                : s("Thanh toán khi tới lấy món tại quán.", "Pay when you pick up your order at the restaurant.")}
            </p>
          </div>

          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submitOrder();
            }}
          >
            <div>
              <label htmlFor={`${idPrefix}-name`} className={labelClass}>{s("Họ tên *", "Your name *")}</label>
              <input
                id={`${idPrefix}-name`}
                type="text"
                autoComplete="name"
                value={form.customerName}
                onChange={(event) => updateForm("customerName", event.target.value)}
                placeholder={s("Ví dụ: Nguyễn Văn A", "e.g. Nguyen Van A")}
                className={`${inputClass} mt-1.5`}
              />
              {fieldErrors.customerName && <p role="alert" className="mt-1 text-xs text-destructive">{fieldErrors.customerName}</p>}
            </div>

            <div>
              <label htmlFor={`${idPrefix}-phone`} className={labelClass}>{s("Số điện thoại *", "Phone number *")}</label>
              <input
                id={`${idPrefix}-phone`}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(event) => updateForm("phone", event.target.value)}
                placeholder="0905 473 728"
                className={`${inputClass} mt-1.5`}
              />
              {fieldErrors.phone && <p role="alert" className="mt-1 text-xs text-destructive">{fieldErrors.phone}</p>}
            </div>

            <div>
              <label htmlFor={`${idPrefix}-email`} className={labelClass}>
                {s("Email nhận xác nhận đơn (không bắt buộc)", "Email for order confirmation (optional)")}
              </label>
              <input
                id={`${idPrefix}-email`}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={form.email}
                onChange={(event) => {
                  emailTouchedRef.current = true;
                  updateForm("email", event.target.value);
                }}
                placeholder="ban@email.com"
                className={`${inputClass} mt-1.5`}
              />
              {fieldErrors.email && <p role="alert" className="mt-1 text-xs text-destructive">{fieldErrors.email}</p>}
            </div>

            <fieldset>
              <legend className={labelClass}>{s("Hình thức nhận món", "How would you like to receive it?")}</legend>
              <div className="mt-1.5 grid grid-cols-2 gap-2" role="radiogroup">
                {(
                  [
                    { value: "DELIVERY", icon: Bike, vi: "Giao hàng COD", en: "Delivery (COD)" },
                    { value: "PICKUP", icon: Store, vi: "Tới lấy", en: "Pick up" },
                  ] as const
                ).map(({ value, icon: Icon, vi, en }) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={form.fulfillment === value}
                    onClick={() => updateForm("fulfillment", value)}
                    className={`flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium transition ${
                      form.fulfillment === value
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border bg-background text-muted-foreground hover:border-primary/60"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {s(vi, en)}
                  </button>
                ))}
              </div>
            </fieldset>

            {form.fulfillment === "DELIVERY" ? (
              <div className="flex flex-col gap-3">
                {user && savedAddress && (
                  <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-background px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={useSavedAddress}
                      onChange={(e) => {
                        setUseSavedAddress(e.target.checked);
                        if (!e.target.checked) updateForm("address", "");
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="text-sm leading-5">
                      <span className="font-medium">
                        {s("Dùng địa chỉ đã lưu trong hồ sơ", "Use my saved profile address")}
                      </span>
                      <span className="block text-xs text-muted-foreground">{savedAddress}</span>
                    </span>
                  </label>
                )}
                {useSavedAddress && savedAddress ? (
                  <p className="flex items-start gap-1.5 rounded-xl bg-primary/5 px-3 py-2.5 text-sm leading-5">
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    {savedAddress}
                  </p>
                ) : (
                  <>
                    <DeliveryAddressField
                      idPrefix={idPrefix}
                      inputClass={inputClass}
                      labelClass={labelClass}
                      error={fieldErrors.address}
                      s={s}
                      onChange={(formatted) => updateForm("address", formatted)}
                    />
                    {user && !savedAddress && (
                      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={saveAddressToProfile}
                          onChange={(e) => setSaveAddressToProfile(e.target.checked)}
                          className="h-4 w-4 shrink-0 accent-primary"
                        />
                        {s(
                          "Lưu địa chỉ này vào hồ sơ cho lần sau",
                          "Save this address to my profile for next time",
                        )}
                      </label>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div>
                <label htmlFor={`${idPrefix}-pickup`} className={labelClass}>
                  {s("Thời gian tới lấy (để trống = sớm nhất có thể)", "Pickup time (leave empty for ASAP)")}
                </label>
                <input
                  id={`${idPrefix}-pickup`}
                  type="datetime-local"
                  value={form.pickupTime}
                  onChange={(event) => updateForm("pickupTime", event.target.value)}
                  className={`${inputClass} mt-1.5`}
                />
                {fieldErrors.pickupTime && <p role="alert" className="mt-1 text-xs text-destructive">{fieldErrors.pickupTime}</p>}
                <p className="mt-1.5 flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                  {s(`Lấy món tại Mix Food: ${PICKUP_ADDRESS}`, `Pick up at Mix Food: ${PICKUP_ADDRESS}`)}
                </p>
              </div>
            )}

            <div>
              <label htmlFor={`${idPrefix}-note`} className={labelClass}>{s("Ghi chú thêm", "Order note")}</label>
              <textarea
                id={`${idPrefix}-note`}
                rows={2}
                value={form.note}
                onChange={(event) => updateForm("note", event.target.value)}
                placeholder={s("Ví dụ: giao trước 12h, gọi khi tới nơi…", "e.g. deliver before noon, call on arrival…")}
                className={`${inputClass} mt-1.5 py-2.5`}
              />
            </div>

            {submitError && (
              <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 px-3.5 py-3 text-sm leading-6 text-destructive">
                {submitError}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary-gradient px-5 text-sm font-semibold text-white shadow-layered transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {s("Đang gửi đơn…", "Sending your order…")}
                </>
              ) : (
                s(`Đặt món · ${formatVnd(subtotal)}`, `Place order · ${formatVnd(subtotal)}`)
              )}
            </button>
            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
              <Phone className="h-3.5 w-3.5" />
              {s("Nhân viên sẽ gọi lại để xác nhận đơn.", "Staff will call you back to confirm the order.")}
            </p>
          </form>
        </>
      )}
    </div>
  );

  if (placedOrder) {
    return (
      <div className="min-h-screen bg-background">
        <Header />
        <main className="page-container pt-16 md:pt-20">
          <section className="mx-auto max-w-xl py-14 text-center md:py-20">
            <CheckCircle2 className="mx-auto h-16 w-16 text-primary" />
            <h1 className="mt-5 font-serif text-3xl font-semibold md:text-4xl">
              {s("Đã nhận đơn của bạn!", "We received your order!")}
            </h1>
            <p className="mt-3 text-sm leading-7 text-muted-foreground md:text-base">
              {s(
                "Nhân viên Mix Food sẽ gọi điện xác nhận đơn trong ít phút. Vui lòng giữ điện thoại bên mình nhé.",
                "Mix Food staff will call to confirm your order within a few minutes. Please keep your phone nearby.",
              )}
            </p>
            <div className="surface-panel mt-8 space-y-2.5 px-6 py-6 text-left text-sm">
              <p className="flex justify-between gap-4">
                <span className="text-muted-foreground">{s("Mã đơn", "Order code")}</span>
                <span className="font-bold tracking-wide">{placedOrder.code}</span>
              </p>
              <p className="flex justify-between gap-4">
                <span className="text-muted-foreground">{s("Tạm tính", "Subtotal")}</span>
                <span className="font-semibold">{formatVnd(placedOrder.subtotal)}</span>
              </p>
              {typeof placedOrder.shippingFee === "number" && placedOrder.shippingFee > 0 && (
                <p className="flex justify-between gap-4">
                  <span className="text-muted-foreground">{s("Phí giao hàng", "Delivery fee")}</span>
                  <span className="font-semibold">{formatVnd(placedOrder.shippingFee)}</span>
                </p>
              )}
              <p className="flex justify-between gap-4 border-t border-border pt-2.5 text-base">
                <span className="font-medium">{s("Tổng cộng", "Total")}</span>
                <span className="font-bold text-primary">{formatVnd(placedOrder.total)}</span>
              </p>
              {placedOrder.shippingNote && (
                <p className="pt-1 text-xs leading-5 text-muted-foreground">{placedOrder.shippingNote}</p>
              )}
              {placedEmail && (
                <p className="flex items-start gap-2 border-t border-border pt-3 text-xs leading-5 text-muted-foreground">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  {s(
                    `Email xác nhận sẽ được gửi tới ${placedEmail} khi nhà hàng xác nhận đơn của bạn.`,
                    `A confirmation email will be sent to ${placedEmail} once the restaurant confirms your order.`,
                  )}
                </p>
              )}
            </div>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => setPlacedOrder(null)}
                className="min-h-11 rounded-full bg-primary-gradient px-6 text-sm font-semibold text-white shadow-layered transition hover:opacity-95"
              >
                {s("Đặt thêm món", "Order more")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlacedOrder(null);
                  requestAnimationFrame(() =>
                    document
                      .getElementById("lich-su-don")
                      ?.scrollIntoView({ behavior: "smooth", block: "start" }),
                  );
                }}
                className="min-h-11 rounded-full border border-border bg-card px-6 text-sm font-medium transition hover:border-primary hover:text-primary"
              >
                {s("Xem đơn của tôi", "View my orders")}
              </button>
              <Link
                to={ROUTES.HOME}
                className="grid min-h-11 place-items-center rounded-full border border-border bg-card px-6 text-sm font-medium transition hover:border-primary hover:text-primary"
              >
                {s("Về trang chủ", "Back to home")}
              </Link>
            </div>
          </section>
        </main>
        <Footer />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className={`pt-16 md:pt-20 ${cartCount > 0 ? "pb-24 lg:pb-0" : ""}`}>
        <section className="border-b border-border/70 bg-secondary/30">
          <div className="page-container py-10 sm:py-14">
            <p className="mb-4 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">
              <ShoppingBag className="h-4 w-4" /> {s("MIX FOOD · BẾP THÁI", "MIX FOOD · THAI KITCHEN")}
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-tight md:text-6xl">
              {s("Thực đơn / Đặt món", "Menu / Order online")}<span className="text-primary">.</span>
            </h1>
            <p className="mt-4 max-w-lg text-sm leading-7 text-muted-foreground md:text-base">
              {s(
                "Xem thực đơn, chạm vào món để xem chi tiết, rồi thêm vào giỏ đặt giao hàng COD tận nơi hoặc tới lấy tại quán. Nhân viên sẽ gọi xác nhận trước khi làm món.",
                "Browse the menu, tap a dish for details, then add it to your cart for COD delivery or pickup at the restaurant. Staff will call to confirm before cooking.",
              )}
            </p>
          </div>
        </section>

        {reorderNotice && (
          <div className="page-container pt-6">
            <p
              role="status"
              className="flex items-start justify-between gap-3 rounded-2xl border border-emerald-300/60 bg-emerald-50 px-4 py-3 text-sm leading-6 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
            >
              <span>{reorderNotice}</span>
              <button
                type="button"
                aria-label={s("Đóng thông báo", "Dismiss")}
                onClick={() => setReorderNotice(null)}
                className="grid h-7 w-7 shrink-0 place-items-center rounded-full transition hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
              >
                <X className="h-4 w-4" />
              </button>
            </p>
          </div>
        )}

        <div className="page-container grid items-start gap-8 py-6 md:py-10 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-10">
          <div className="min-w-0">
          <div className="sticky top-16 z-30 -mx-1 border-b border-border/70 bg-background/95 px-1 py-3.5 backdrop-blur-md md:top-20">
            <form
              className="flex flex-col gap-2.5 min-[560px]:flex-row min-[560px]:items-center"
              onSubmit={(event) => { event.preventDefault(); scrollToResults(); }}
            >
              <div className="relative min-w-0 flex-1 min-[560px]:max-w-sm">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={s("Tìm món ăn…", "Search dishes…")}
                  aria-label={s("Tìm món ăn", "Search dishes")}
                  className="min-h-11 w-full rounded-full border border-border bg-card pl-10 pr-4 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/30"
                />
              </div>
              {orderableCategories.length > 0 && (
                <div className="relative min-w-0 min-[560px]:w-60">
                  <label htmlFor="online-order-category" className="sr-only">
                    {s("Danh mục món ăn", "Dish category")}
                  </label>
                  <select
                    id="online-order-category"
                    value={selectedCategory ?? ""}
                    onChange={(event) => handleCategoryChange(event.target.value)}
                    className="min-h-11 w-full appearance-none truncate rounded-full border border-border bg-card pl-4 pr-10 text-sm font-medium text-foreground outline-none transition hover:border-primary/60 focus:border-primary focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <option value="">
                      {s("Tất cả", "All")} ({orderableCategories.reduce((total, category) => total + category.items.length, 0)})
                    </option>
                    {orderableCategories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {(vn ? category.vn : category.en) || category.en || category.vn} ({category.items.length})
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </form>
          </div>
          <div ref={resultsRef} className="scroll-mt-44 pt-6 md:scroll-mt-48 md:pt-8">
            {isLoading ? (
              <div role="status" aria-label={s("Đang tải thực đơn…", "Loading the menu…")} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
                {Array.from({ length: 6 }, (_, index) => (
                  <div key={index} aria-hidden="true" className="overflow-hidden rounded-2xl border border-border/70 bg-card">
                    <div className="aspect-[4/3] animate-pulse bg-secondary" />
                    <div className="space-y-2 p-4">
                      <div className="h-4 w-3/4 animate-pulse rounded bg-secondary" />
                      <div className="h-4 w-1/2 animate-pulse rounded bg-secondary" />
                    </div>
                  </div>
                ))}
                <span className="sr-only">{s("Đang tải thực đơn…", "Loading the menu…")}</span>
              </div>
            ) : error ? (
              <div role="alert" className="rounded-3xl border border-border bg-card px-5 py-16 text-center">
                <p className="text-muted-foreground">
                  {s(
                    "Chưa tải được thực đơn. Vui lòng thử lại, hoặc gọi 0905 473 728 để đặt món.",
                    "We could not load the menu. Please try again, or call 0905 473 728 to order.",
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => void refetch()}
                  className="mx-auto mt-5 flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-medium transition hover:border-primary hover:text-primary"
                >
                  <RotateCcw className="h-4 w-4" />
                  {s("Thử lại", "Try again")}
                </button>
              </div>
            ) : visibleCategories.length === 0 ? (
              <div className="rounded-3xl border border-border bg-card px-5 py-16 text-center">
                <p className="text-muted-foreground">
                  {orderableCategories.length === 0
                    ? s("Thực đơn đang được cập nhật, vui lòng quay lại sau.", "The menu is being updated, please come back soon.")
                    : s("Không tìm thấy món phù hợp. Thử từ khoá khác nhé.", "No dishes match your search. Try another keyword.")}
                </p>
                {(searchQuery || selectedCategory) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory(null);
                    }}
                    className="mx-auto mt-5 flex min-h-11 items-center gap-2 rounded-full border border-border bg-background px-5 text-sm font-medium transition hover:border-primary hover:text-primary"
                  >
                    <RotateCcw className="h-4 w-4" />
                    {s("Xem tất cả món", "Show all dishes")}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-10 md:space-y-14">
                {visibleCategories.map((category) => (
                  <section key={category.id} aria-label={(vn ? category.vn : category.en) || category.en}>
                    <h2 className="font-serif text-2xl font-semibold md:text-3xl">
                      {(vn ? category.vn : category.en) || category.en || category.vn}
                    </h2>
                    <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
                      {category.items.map((item) => {
                        const quantity = quantityOf(item.id);
                        const name = (vn ? item.name.vn : item.name.en) || item.name.en || item.name.vn;
                        const description = item.description
                          ? (vn ? item.description.vn : item.description.en) || item.description.en || item.description.vn
                          : "";
                        return (
                          <article
                            key={item.id}
                            className="flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card shadow-layered"
                          >
                            <button
                              type="button"
                              onClick={() => { setDetailDish({ item, categoryName: (vn ? category.vn : category.en) || category.en || category.vn }); setDetailQuantity(1); }}
                              aria-label={s(`Xem chi tiết: ${name}`, `View details: ${name}`)}
                              aria-haspopup="dialog"
                              className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={name}
                                loading="lazy"
                                onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = FALLBACK_IMAGE; }}
                                className="aspect-[4/3] w-full object-cover"
                              />
                            ) : (
                              <span className="relative block aspect-[4/3] w-full overflow-hidden bg-[#1c0f08]">
                                <img src={FALLBACK_IMAGE} alt="" aria-hidden="true" loading="lazy" className="absolute inset-0 size-full object-cover" />
                                <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 to-transparent" />
                                <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                                  {s("Hình ảnh đang cập nhật", "Photo coming soon")}
                                </span>
                              </span>
                            )}
                            </button>
                            <div className="flex flex-1 flex-col p-3.5 md:p-4">
                              <h3 className="text-sm font-semibold leading-5 md:text-base">
                                <button type="button" onClick={() => { setDetailDish({ item, categoryName: (vn ? category.vn : category.en) || category.en || category.vn }); setDetailQuantity(1); }} className="text-left hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{name}</button>
                              </h3>
                              {description && (
                                <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">{description}</p>
                              )}
                              <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
                                <span className="text-sm font-bold text-primary md:text-base">{item.price > 0 ? formatVnd(item.price) : s("Sắp ra mắt", "Coming soon")}</span>
                                {item.price <= 0 ? (
                                  <span className="rounded-full border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground">{s("Chưa bán online", "Not sold online yet")}</span>
                                ) : quantity === 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => addToCart(item)}
                                    aria-label={s(`Thêm ${name} vào giỏ`, `Add ${name} to cart`)}
                                    className="flex min-h-9 items-center gap-1 rounded-full bg-primary-gradient px-3.5 text-sm font-semibold text-white transition hover:opacity-95"
                                  >
                                    <Plus className="h-4 w-4" />
                                    {s("Thêm", "Add")}
                                  </button>
                                ) : (
                                  <span className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      aria-label={s("Giảm số lượng", "Decrease quantity")}
                                      onClick={() => setQuantity(item.id, quantity - 1)}
                                      className="grid h-9 w-9 place-items-center rounded-full border border-border bg-background transition hover:border-primary hover:text-primary"
                                    >
                                      <Minus className="h-4 w-4" />
                                    </button>
                                    <span className="min-w-5 text-center text-sm font-semibold" aria-live="polite">{quantity}</span>
                                    <button
                                      type="button"
                                      aria-label={s("Tăng số lượng", "Increase quantity")}
                                      onClick={() => setQuantity(item.id, quantity + 1)}
                                      className="grid h-9 w-9 place-items-center rounded-full bg-primary-gradient text-white transition hover:opacity-95"
                                    >
                                      <Plus className="h-4 w-4" />
                                    </button>
                                  </span>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
          </div>

          <aside className="surface-panel sticky top-24 hidden max-h-[calc(100dvh-7.5rem)] overflow-y-auto overscroll-contain p-5 lg:block">
            {renderCartPanel("desktop")}
          </aside>
        </div>

        <section className="page-container pb-2 pt-2 md:pb-4">
          <div className="flex flex-col items-start justify-between gap-6 rounded-3xl bg-[#30251f] p-7 text-[#fff8ee] sm:flex-row sm:items-center md:p-10">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-[#eabda4]">MIX FOOD · DA NANG</p>
              <h2 className="font-serif text-2xl font-semibold md:text-3xl">{s("Muốn thưởng thức tại quán?", "Prefer to dine in?")}</h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#e4d4c8]">{s("Đặt bàn trước để Mix Food giữ chỗ đẹp cho bạn tại K49 Nguyễn Văn Thoại, Sơn Trà, Đà Nẵng.", "Reserve ahead and we will keep a good table for you at K49 Nguyen Van Thoai, Son Tra, Da Nang.")}</p>
            </div>
            <Link to={ROUTES.BOOKING} className="inline-flex min-h-12 shrink-0 items-center gap-3 rounded-full bg-[#fff8ee] px-6 text-sm font-semibold text-[#30251f] transition-colors hover:bg-white">{s("Đặt bàn", "Reserve a table")}<ArrowUpRight className="h-4 w-4" /></Link>
          </div>
        </section>

        <div className="page-container border-t border-border/70 py-10 md:py-14">
          <OrderHistorySection onReorder={handleReorder} />
        </div>
      </main>
      <Footer />


      {/* Dish detail: browse like the old menu, add to cart in place */}
      <Dialog open={detailDish !== null} onOpenChange={(open) => { if (!open) setDetailDish(null); }}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-4xl gap-0 overflow-hidden rounded-3xl border-0 bg-card p-0 sm:rounded-3xl [&>button]:right-3 [&>button]:top-3 [&>button]:z-10 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:border [&>button]:border-border [&>button]:bg-card [&>button]:opacity-100 [&>button]:shadow-sm">
          {detailDish && (() => {
            const item = detailDish.item;
            const name = (vn ? item.name.vn : item.name.en) || item.name.en || item.name.vn;
            const description = item.description
              ? (vn ? item.description.vn : item.description.en) || item.description.en || item.description.vn
              : "";
            return (
              <div className="grid max-h-[calc(100dvh-2rem)] overflow-y-auto md:grid-cols-2">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#1c0f08] md:aspect-auto md:min-h-full">
                  <img src={FALLBACK_IMAGE} alt="" aria-hidden="true" className="absolute inset-0 size-full object-cover" />
                  <img
                    src={item.image || FALLBACK_IMAGE}
                    onError={(event) => { event.currentTarget.onerror = null; event.currentTarget.src = FALLBACK_IMAGE; }}
                    alt={name}
                    className="absolute inset-0 size-full object-cover"
                  />
                  {!item.image && (
                    <span className="absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                      {s("Hình ảnh đang cập nhật", "Photo coming soon")}
                    </span>
                  )}
                </div>
                <div className="flex flex-col p-5 sm:p-8 md:pt-14">
                  <p className="mb-3 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{detailDish.categoryName || "Mix Food"}</p>
                  <DialogTitle className="font-serif text-2xl font-semibold leading-tight sm:text-3xl">{name}</DialogTitle>
                  <p className="mt-4 text-2xl font-bold tabular-nums text-primary">{item.price > 0 ? formatVnd(item.price) : s("Sắp ra mắt", "Coming soon")}</p>
                  <div className="my-6 h-px bg-border/70" />
                  <h3 className="mb-2 text-sm font-semibold">{s("Về món ăn", "About this dish")}</h3>
                  <DialogDescription className="whitespace-pre-line text-sm leading-7">
                    {description || s(
                      "Mô tả chi tiết đang được cập nhật. Bạn có thể liên hệ nhân viên để tìm hiểu thêm về món ăn và thành phần.",
                      "The full description is being updated. Ask our team for more about this dish and its ingredients.",
                    )}
                  </DialogDescription>
                  <div className="mb-6 mt-5 flex items-start gap-2.5 rounded-xl bg-secondary/60 p-3.5 text-xs leading-5 text-muted-foreground">
                    <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p>{s("Vui lòng báo nhân viên nếu bạn dị ứng thực phẩm hoặc có yêu cầu riêng về độ cay.", "Please let our team know about food allergies or your preferred spice level.")}</p>
                  </div>
                  {item.price > 0 ? (
                    <div className="mt-auto flex items-center gap-3">
                      <span className="flex items-center gap-1.5">
                        <button type="button" aria-label={s("Giảm số lượng", "Decrease quantity")} onClick={() => setDetailQuantity((q) => Math.max(1, q - 1))} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background transition hover:border-primary hover:text-primary">
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="min-w-6 text-center text-sm font-semibold" aria-live="polite">{detailQuantity}</span>
                        <button type="button" aria-label={s("Tăng số lượng", "Increase quantity")} onClick={() => setDetailQuantity((q) => Math.min(MAX_QUANTITY, q + 1))} className="grid h-11 w-11 place-items-center rounded-full border border-border bg-background transition hover:border-primary hover:text-primary">
                          <Plus className="h-4 w-4" />
                        </button>
                      </span>
                      <button
                        type="button"
                        onClick={() => { addToCart(item, detailQuantity); setDetailDish(null); if (window.innerWidth < 1024) setCartOpen(true); }}
                        className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary-gradient px-5 text-sm font-semibold text-white shadow-layered transition hover:opacity-95"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        {s(`Thêm vào giỏ · ${formatVnd(item.price * detailQuantity)}`, `Add to cart · ${formatVnd(item.price * detailQuantity)}`)}
                      </button>
                    </div>
                  ) : (
                    <Link to={ROUTES.BOOKING} onClick={() => setDetailDish(null)} className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
                      {s("Đặt bàn thưởng thức", "Reserve a table")}<ArrowUpRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Mobile sticky cart bar */}
      {cartCount > 0 && !cartOpen && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur-md lg:hidden">
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="flex min-h-12 w-full items-center justify-between rounded-full bg-primary-gradient px-5 text-sm font-semibold text-white shadow-layered"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              {s(`Xem giỏ · ${cartCount} món`, `View cart · ${cartCount} items`)}
            </span>
            <span>{formatVnd(subtotal)}</span>
          </button>
        </div>
      )}

      {/* Mobile cart drawer */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={s("Giỏ hàng", "Cart")}>
          <button
            type="button"
            aria-label={s("Đóng giỏ hàng", "Close cart")}
            onClick={() => setCartOpen(false)}
            className="absolute inset-0 bg-black/50"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-3xl bg-card px-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] pt-4 shadow-layered">
            <button
              type="button"
              aria-label={s("Đóng giỏ hàng", "Close cart")}
              onClick={() => setCartOpen(false)}
              className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-full border border-border bg-background text-muted-foreground transition hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
            {renderCartPanel("mobile")}
          </div>
        </div>
      )}
    </div>
  );
};

export default OnlineOrderPage;
