import { describe, expect, it } from "vitest";
import {
  isAtLeastAdvanceFromVietnamNow,
  isPastVietnamDate,
  minimumBookingTimeForDate,
  vietnamNow,
  vietnamToday,
} from "./vietnamTime";

// 2026-12-23T17:25:00Z is 00:25 on 24/12 in Vietnam — the exact moment the
// cross-check caught a UTC browser still treating 23/12 as "today".
const vnAfterMidnight = new Date("2026-12-23T17:25:00Z");

describe("vietnamTime", () => {
  it("reports the Vietnam calendar day after VN midnight", () => {
    expect(vietnamNow(vnAfterMidnight)).toEqual({ dateKey: "2026-12-24", minutes: 25 });
    const today = vietnamToday(vnAfterMidnight);
    expect([today.getFullYear(), today.getMonth() + 1, today.getDate()]).toEqual([2026, 12, 24]);
  });

  it("treats the UTC date as already past in Vietnam", () => {
    expect(isPastVietnamDate(new Date(2026, 11, 23), vnAfterMidnight)).toBe(true);
    expect(isPastVietnamDate(new Date(2026, 11, 24), vnAfterMidnight)).toBe(false);
  });

  it("locks today by Vietnam clock plus the 30 minute buffer", () => {
    // 19:00 VN (12:00Z): earliest bookable today is 19:30.
    const vnEvening = new Date("2026-12-24T12:00:00Z");
    expect(minimumBookingTimeForDate(new Date(2026, 11, 24), "09:00", 30, vnEvening)).toBe("19:30");
    expect(minimumBookingTimeForDate(new Date(2026, 11, 25), "09:00", 30, vnEvening)).toBe("09:00");
    expect(isAtLeastAdvanceFromVietnamNow(new Date(2026, 11, 24), "19:15", 30, vnEvening)).toBe(false);
    expect(isAtLeastAdvanceFromVietnamNow(new Date(2026, 11, 24), "19:30", 30, vnEvening)).toBe(true);
  });

  it("rounds the earliest time up to the next 5-minute picker step", () => {
    // 19:06 VN (12:06Z) + 30 buffer = 19:36, not a selectable minute;
    // the default must land on 19:40, never 19:35 (inside the buffer).
    const vn1906 = new Date("2026-12-24T12:06:00Z");
    expect(minimumBookingTimeForDate(new Date(2026, 11, 24), "09:00", 30, vn1906)).toBe("19:40");
    // 19:05 VN + 30 = 19:35 exactly on a step: stays 19:35.
    const vn1905 = new Date("2026-12-24T12:05:00Z");
    expect(minimumBookingTimeForDate(new Date(2026, 11, 24), "09:00", 30, vn1905)).toBe("19:35");
  });

  it("opens at opening time in the small hours", () => {
    expect(minimumBookingTimeForDate(new Date(2026, 11, 24), "09:00", 30, vnAfterMidnight)).toBe("09:00");
  });
});
