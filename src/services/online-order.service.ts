/**
 * Online ordering API + on-device order history.
 *
 * Prices are always calculated by the server from productId + quantity;
 * the client never sends prices. For delivery orders the shipping fee is
 * confirmed by staff over the phone, so the response total may only cover
 * the dishes (see shippingNote).
 *
 * Auth: when the customer is logged in, the access token is sent as an
 * Authorization header (the shared axios interceptor also adds it; we set
 * it explicitly here so order creation/claiming is tied to the account
 * even if interceptor behaviour changes). Guests simply send no header.
 *
 * Guest history lives in localStorage under `mixfoodOrderHistory` so a
 * customer who ordered without an account can still see their orders,
 * refresh each order's status via POST /online-orders/lookup, reorder,
 * and — after logging in — claim those orders into their account via
 * POST /online-orders/claim.
 */

import { clamp } from "@fatdevcon/precisekit/math";
import axios from "@/lib/axios";
import { authStorage } from "@/utils/storage";

export type OnlineOrderFulfillment = "DELIVERY" | "PICKUP";

export type OnlineOrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PREPARING"
  | "READY"
  | "DELIVERING"
  | "COMPLETED"
  | "CANCELLED";

export interface OnlineOrderItemPayload {
  productId: number;
  quantity: number;
  note?: string;
}

export interface CreateOnlineOrderPayload {
  customerName: string;
  phone: string;
  /** Optional: confirmation email is sent here once staff confirm. */
  customerEmail?: string;
  fulfillment: OnlineOrderFulfillment;
  /** Required when fulfillment is DELIVERY. */
  address?: string;
  /** ISO datetime; only for PICKUP. Omit for "as soon as possible". */
  pickupTime?: string;
  note?: string;
  items: OnlineOrderItemPayload[];
  /** Same key on retry = same order, so a double submit cannot duplicate. */
  idempotencyKey?: string;
}

export interface OnlineOrderResponse {
  id: number | string;
  code: string;
  status: string;
  subtotal: number;
  shippingFee?: number | null;
  total: number;
  shippingNote?: string | null;
  [key: string]: unknown;
}

/** One dish line as stored in the on-device guest history. */
export interface StoredOrderHistoryItem {
  productId: number;
  name: string;
  quantity: number;
  price: number;
  note: string;
}

/** Exact shape persisted in localStorage `mixfoodOrderHistory`. */
export interface StoredOrderHistoryEntry {
  code: string;
  phone: string;
  name: string;
  total: number;
  fulfillment: OnlineOrderFulfillment;
  createdAt: string;
  items: StoredOrderHistoryItem[];
}

/** Display model merging guest (local) and account (server) orders. */
export interface OrderHistoryEntry extends Omit<StoredOrderHistoryEntry, "items"> {
  /** "account" = returned by GET /online-orders/my; "guest" = local only. */
  source: "account" | "guest";
  /** Latest known server status; undefined until refreshed/loaded. */
  status?: string;
  items: Array<
    Omit<StoredOrderHistoryItem, "productId"> & {
      productId: number | null;
      nameVn?: string;
      nameEn?: string;
    }
  >;
}

export const ORDER_HISTORY_STORAGE_KEY = "mixfoodOrderHistory";
export const ORDER_HISTORY_LIMIT = 50;

const authHeaders = (): Record<string, string> | undefined => {
  const token = authStorage.getAccessToken();
  return token ? { Authorization: `Bearer ${token}` } : undefined;
};

/* ------------------------------------------------------------------ */
/* Local guest history                                                 */
/* ------------------------------------------------------------------ */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const sanitizeStoredEntry = (value: unknown): StoredOrderHistoryEntry | null => {
  if (!isRecord(value) || typeof value.code !== "string" || !value.code) return null;
  const items = Array.isArray(value.items)
    ? value.items.flatMap((item) => {
        if (!isRecord(item)) return [];
        const productId = toNumber(item.productId, NaN);
        const quantity = Math.floor(toNumber(item.quantity, NaN));
        if (!Number.isFinite(productId) || !Number.isFinite(quantity) || quantity <= 0) return [];
        return [
          {
            productId,
            name: String(item.name ?? ""),
            quantity: clamp(quantity, 1, 99),
            price: Math.max(0, toNumber(item.price)),
            note: String(item.note ?? ""),
          },
        ];
      })
    : [];
  return {
    code: value.code,
    phone: String(value.phone ?? ""),
    name: String(value.name ?? ""),
    total: Math.max(0, toNumber(value.total)),
    fulfillment: value.fulfillment === "PICKUP" ? "PICKUP" : "DELIVERY",
    createdAt:
      typeof value.createdAt === "string" && value.createdAt
        ? value.createdAt
        : new Date().toISOString(),
    items,
  };
};

export const loadOrderHistory = (): StoredOrderHistoryEntry[] => {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(ORDER_HISTORY_STORAGE_KEY) ?? "[]",
    ) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .map(sanitizeStoredEntry)
      .filter((entry): entry is StoredOrderHistoryEntry => {
        if (!entry || seen.has(entry.code)) return false;
        seen.add(entry.code);
        return true;
      })
      .slice(0, ORDER_HISTORY_LIMIT);
  } catch {
    return [];
  }
};

const persistOrderHistory = (entries: StoredOrderHistoryEntry[]) => {
  try {
    localStorage.setItem(
      ORDER_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, ORDER_HISTORY_LIMIT)),
    );
  } catch {
    // Storage full/blocked: history is a convenience, never block ordering.
  }
};

/** Save a just-placed order (newest first, deduped by code, capped). */
export const saveOrderToHistory = (entry: StoredOrderHistoryEntry): StoredOrderHistoryEntry[] => {
  const clean = sanitizeStoredEntry(entry);
  const rest = loadOrderHistory().filter((item) => item.code !== entry.code);
  const next = clean ? [clean, ...rest] : rest;
  persistOrderHistory(next);
  return next.slice(0, ORDER_HISTORY_LIMIT);
};

export const removeOrdersFromHistory = (codes: string[]): StoredOrderHistoryEntry[] => {
  const drop = new Set(codes);
  const next = loadOrderHistory().filter((entry) => !drop.has(entry.code));
  persistOrderHistory(next);
  return next;
};

export const clearOrderHistory = () => {
  try {
    localStorage.removeItem(ORDER_HISTORY_STORAGE_KEY);
  } catch {
    // Ignore: nothing else we can do if storage is blocked.
  }
};

/* ------------------------------------------------------------------ */
/* Server order normalisation                                          */
/* ------------------------------------------------------------------ */

const nameParts = (value: unknown): { name: string; nameVn?: string; nameEn?: string } => {
  if (typeof value === "string") return { name: value };
  if (isRecord(value)) {
    const vn = typeof value.vn === "string" ? value.vn : typeof value.vi === "string" ? value.vi : "";
    const en = typeof value.en === "string" ? value.en : "";
    return { name: vn || en, nameVn: vn || undefined, nameEn: en || undefined };
  }
  return { name: "" };
};

/**
 * Accepts the order shape the backend returns today (customerName,
 * productNameSnapshot/priceSnapshot on items) as well as plainer
 * name/price variants, so lookup/my/claim stay robust while the
 * backend endpoints settle.
 */
export const normalizeServerOrder = (raw: unknown): OrderHistoryEntry | null => {
  const order = isRecord(raw) && isRecord(raw.order) ? raw.order : raw;
  if (!isRecord(order) || typeof order.code !== "string" || !order.code) return null;
  const rawItems = Array.isArray(order.items) ? order.items : [];
  return {
    code: order.code,
    phone: String(order.phone ?? ""),
    name: String(order.customerName ?? order.name ?? ""),
    total: Math.max(0, toNumber(order.total)),
    fulfillment: order.fulfillment === "PICKUP" ? "PICKUP" : "DELIVERY",
    createdAt:
      typeof order.createdAt === "string" && order.createdAt
        ? order.createdAt
        : new Date().toISOString(),
    source: "account",
    status: typeof order.status === "string" ? order.status : undefined,
    items: rawItems.flatMap((item) => {
      if (!isRecord(item)) return [];
      const quantity = Math.floor(toNumber(item.quantity, NaN));
      if (!Number.isFinite(quantity) || quantity <= 0) return [];
      const product = isRecord(item.product) ? item.product : null;
      const productIdRaw = item.productId ?? product?.id;
      const productId = productIdRaw == null ? null : toNumber(productIdRaw, NaN);
      const names = nameParts(
        item.productNameSnapshot ?? item.nameSnapshot ?? item.name ?? product?.name,
      );
      return [
        {
          productId: productId !== null && Number.isFinite(productId) ? productId : null,
          name: names.name,
          nameVn: names.nameVn,
          nameEn: names.nameEn,
          quantity: clamp(quantity, 1, 99),
          price: Math.max(0, toNumber(item.priceSnapshot ?? item.price ?? item.unitPrice)),
          note: String(item.note ?? item.notes ?? ""),
        },
      ];
    }),
  };
};

const normalizeOrderList = (data: unknown): OrderHistoryEntry[] => {
  const list = Array.isArray(data)
    ? data
    : isRecord(data)
      ? [data.orders, data.items, data.data].find(Array.isArray) ?? []
      : [];
  const seen = new Set<string>();
  return (list as unknown[])
    .map(normalizeServerOrder)
    .filter((entry): entry is OrderHistoryEntry => {
      if (!entry || seen.has(entry.code)) return false;
      seen.add(entry.code);
      return true;
    })
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
};

export const onlineOrderService = {
  async createOrder(payload: CreateOnlineOrderPayload): Promise<OnlineOrderResponse> {
    const headers = authHeaders();
    const response = await axios.post<OnlineOrderResponse>("/online-orders", payload, {
      ...(headers ? { headers } : {}),
    });
    return response.data;
  },

  /** Orders tied to the logged-in account. Requires auth. */
  async getMyOrders(): Promise<OrderHistoryEntry[]> {
    const headers = authHeaders();
    const response = await axios.get<unknown>("/online-orders/my", {
      ...(headers ? { headers } : {}),
    });
    return normalizeOrderList(response.data);
  },

  /** Guest status lookup: order code + the phone used when ordering. */
  async lookupOrder(code: string, phone: string): Promise<OrderHistoryEntry | null> {
    const response = await axios.post<unknown>("/online-orders/lookup", { code, phone });
    return normalizeServerOrder(response.data);
  },

  /** Attach a guest order to the logged-in account. Requires auth. */
  async claimOrder(code: string, phone: string): Promise<OrderHistoryEntry | null> {
    const headers = authHeaders();
    const response = await axios.post<unknown>(
      "/online-orders/claim",
      { code, phone },
      { ...(headers ? { headers } : {}) },
    );
    return normalizeServerOrder(response.data);
  },
};
