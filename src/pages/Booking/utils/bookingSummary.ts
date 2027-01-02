/**
 * Data handed from the booking form to the success page through router state.
 * Only values the guest just typed are carried over; nothing is fetched or invented.
 */
export interface BookingSummary {
  /** Backend booking id, when the create response provided one. */
  id?: number
  name: string
  phone: string
  email?: string
  /** Calendar date as `yyyy-MM-dd`. */
  date: string
  /** Time as `HH:mm`. */
  time: string
  guests: number
  note?: string
}

export interface BookingSuccessState {
  reservation: BookingSummary
}

/** Narrow unknown router state to a usable summary (state is absent after a direct visit). */
export const readBookingSummary = (state: unknown): BookingSummary | null => {
  const reservation = (state as Partial<BookingSuccessState> | null | undefined)?.reservation
  if (!reservation) return null
  const { id, name, phone, email, date, time, guests, note } = reservation
  if (typeof name !== "string" || typeof phone !== "string") return null
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  if (typeof time !== "string" || typeof guests !== "number" || !Number.isFinite(guests)) return null
  // id/email are optional so router state created before they existed
  // (or by an older backend response) still reads back cleanly.
  return {
    id: typeof id === "number" && Number.isFinite(id) ? id : undefined,
    name,
    phone,
    email: typeof email === "string" && email ? email : undefined,
    date,
    time,
    guests,
    note: typeof note === "string" && note ? note : undefined,
  }
}

/**
 * Normalize a backend reservationDate to `yyyy-MM-dd`. The API may return a
 * plain calendar date or a full ISO timestamp; timestamps are read in the
 * restaurant timezone so the business day never shifts. Falls back to the
 * date the guest typed when the value is missing or unparseable.
 */
export const normalizeBookingDate = (value: string | undefined | null, fallback: string): string => {
  if (!value) return fallback
  const plain = value.match(/^(\d{4}-\d{2}-\d{2})/)
  if (plain && value.length === 10) return plain[1]
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return plain ? plain[1] : fallback
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(parsed)
      .map((part) => [part.type, part.value]),
  )
  return `${parts.year}-${parts.month}-${parts.day}`
}

/** Normalize a backend reservationTime (`HH:mm` or `HH:mm:ss`) to `HH:mm`. */
export const normalizeBookingTime = (value: string | undefined | null, fallback: string): string => {
  const match = value?.match(/^([01]\d|2[0-3]):([0-5]\d)/)
  return match ? `${match[1]}:${match[2]}` : fallback
}

/** Parse a `yyyy-MM-dd` string as a local calendar date (avoids UTC day shifts). */
export const parseBookingDate = (date: string): Date => {
  const [year, month, day] = date.split("-").map(Number)
  return new Date(year, month - 1, day)
}
