/**
 * Online ordering (guest checkout) API.
 *
 * Prices are always calculated by the server from productId + quantity;
 * the client never sends prices. For delivery orders the shipping fee is
 * confirmed by staff over the phone, so the response total may only cover
 * the dishes (see shippingNote).
 */

import axios from "@/lib/axios";

export type OnlineOrderFulfillment = "DELIVERY" | "PICKUP";

export interface OnlineOrderItemPayload {
  productId: number;
  quantity: number;
  note?: string;
}

export interface CreateOnlineOrderPayload {
  customerName: string;
  phone: string;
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

export const onlineOrderService = {
  async createOrder(payload: CreateOnlineOrderPayload): Promise<OnlineOrderResponse> {
    const response = await axios.post<OnlineOrderResponse>("/online-orders", payload);
    return response.data;
  },
};
