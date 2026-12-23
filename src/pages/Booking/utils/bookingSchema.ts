import { LucideIcon } from "lucide-react";
import { z } from "zod";
import { BOOKING_WINDOW, VALIDATION } from "@/constants";
import { isAtLeastAdvanceFromVietnamNow } from "./vietnamTime";

export const bookingSchema = z.object({
  name: z.string().min(2, "Tên phải có ít nhất 2 ký tự").max(50, "Tên không được quá 50 ký tự"),
  phone: z.string().regex(/^(0|\+84)[3-9][0-9]{8}$/, "Số điện thoại không hợp lệ"),
  email: z.string().trim().email("Email không hợp lệ").optional().or(z.literal("")),
  date: z.date({
    required_error: "Vui lòng chọn ngày đặt bàn",
  }),
  time: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vui lòng nhập giờ hợp lệ"),
  guests: z.coerce
    .number({ required_error: "Vui lòng nhập số lượng khách", invalid_type_error: "Vui lòng nhập số lượng khách" })
    .int()
    .min(1, "Số lượng khách phải ít nhất 1")
    .max(50, "Số lượng khách tối đa 50"),
  specialRequests: z.string().max(500, "Yêu cầu đặc biệt không được quá 500 ký tự").optional(),
}).refine((data) => {
  // Past-time lock follows the restaurant clock (Asia/Ho_Chi_Minh), not the
  // guest browser timezone.
  if (!isAtLeastAdvanceFromVietnamNow(data.date, data.time, VALIDATION.MIN_ADVANCE_BOOKING_MINUTES)) {
    return false;
  }
  if (data.time < BOOKING_WINDOW.OPEN || data.time > BOOKING_WINDOW.LAST_BOOKING) {
    return false;
  }
  return true;
}, {
  message: `Giờ đặt bàn phải trong khung ${BOOKING_WINDOW.OPEN} - ${BOOKING_WINDOW.LAST_BOOKING} và đặt trước ít nhất ${VALIDATION.MIN_ADVANCE_BOOKING_MINUTES} phút trước giờ đến`,
  path: ["time"]
})

export interface IBookingInfo{
  title: string;
  desription: string;
  icon: LucideIcon ;
}

export type BookingFormValues = z.infer<typeof bookingSchema>



