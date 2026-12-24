/**
 * Restaurant-local time helpers.
 *
 * Booking locks must follow Asia/Ho_Chi_Minh no matter where the guest's
 * browser sits (a UTC browser at 00:25 VN previously saw "yesterday" and
 * could pick times already past in Da Nang).
 */
export const RESTAURANT_TIME_ZONE = "Asia/Ho_Chi_Minh";

const partsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: RESTAURANT_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface VietnamNow {
  /** Calendar date in Vietnam, yyyy-MM-dd. */
  dateKey: string;
  /** Minutes since Vietnam midnight. */
  minutes: number;
}

export const vietnamNow = (instant: Date = new Date()): VietnamNow => {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(instant).map((part) => [part.type, part.value]),
  );
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
  };
};

/** yyyy-MM-dd for a calendar Date, using its local Y/M/D fields. */
export const dateKeyOf = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * A Date whose local calendar fields equal today's date in Vietnam, so the
 * calendar widget, the dd/MM/yyyy label and the yyyy-MM-dd payload all agree
 * on the restaurant's business day in every browser timezone.
 */
export const vietnamToday = (instant: Date = new Date()): Date => {
  const [year, month, day] = vietnamNow(instant).dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
};

export const isVietnamToday = (date: Date, instant: Date = new Date()): boolean =>
  dateKeyOf(date) === vietnamNow(instant).dateKey;

export const isPastVietnamDate = (date: Date, instant: Date = new Date()): boolean =>
  dateKeyOf(date) < vietnamNow(instant).dateKey;

const toMinutes = (time: string): number => {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
};

const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/**
 * Earliest bookable time for a calendar date: opening time for future days,
 * otherwise Vietnam-now plus the advance-booking buffer. May return a time
 * past last booking, which the caller treats as "no times left today".
 */
export const minimumBookingTimeForDate = (
  date: Date,
  open: string,
  advanceMinutes: number,
  instant: Date = new Date(),
): string => {
  if (!isVietnamToday(date, instant)) return open;
  const earliest = vietnamNow(instant).minutes + advanceMinutes;
  // Round UP to the next 5-minute step the picker offers: at 19:06 the
  // raw buffer gives 19:36, a minute the picker cannot select, so the
  // highlighted default looked broken (cross-check 2026-12-24). 19:36
  // becomes 19:40; an exact step (19:30) stays put.
  const stepped = Math.ceil(Math.max(earliest, toMinutes(open)) / 5) * 5;
  return toTime(stepped);
};

/** True when date+time is at least `advanceMinutes` ahead of Vietnam now. */
export const isAtLeastAdvanceFromVietnamNow = (
  date: Date,
  time: string,
  advanceMinutes: number,
  instant: Date = new Date(),
): boolean => {
  const now = vietnamNow(instant);
  const key = dateKeyOf(date);
  if (key !== now.dateKey) return key > now.dateKey;
  return toMinutes(time) >= now.minutes + advanceMinutes;
};
