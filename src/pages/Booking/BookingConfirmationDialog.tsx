import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useLanguage } from "@/contexts/LanguageContext"
import type { ReservationHoldPolicy, ReservationStatus } from "@/types"
import { motion } from "framer-motion"
import { CalendarCheck, CheckCircle2, Clock, Hourglass, Users } from "lucide-react"
import { useRef } from "react"
import { parseBookingDate } from "./utils/bookingSummary"

/** Everything the confirmation popup shows, already merged from the
 * backend response with the typed form values as fallback. */
export interface BookingConfirmationData {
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
  status?: ReservationStatus
  holdPolicy?: ReservationHoldPolicy
}

interface BookingConfirmationDialogProps {
  open: boolean
  data: BookingConfirmationData | null
  onOpenChange: (open: boolean) => void
  /** "Confirm, I understand" — goes to the booking success page. */
  onConfirm: () => void
  /** "View booking details" — profile reservations or the success page. */
  onViewDetails: () => void
}

/**
 * Confirmation popup shown immediately after POST /reservations succeeds.
 * It only displays the booking that was just created: closing and
 * reopening it never submits anything.
 */
export const BookingConfirmationDialog = ({
  open,
  data,
  onOpenChange,
  onConfirm,
  onViewDetails,
}: BookingConfirmationDialogProps) => {
  const { t } = useLanguage()
  const confirmButtonRef = useRef<HTMLButtonElement>(null)

  if (!data) return null

  const formattedDate = new Intl.DateTimeFormat(t.locale, {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  }).format(parseBookingDate(data.date))

  const guestsLabel = t.bookingPopupGuests.replace(
    "{count}",
    String(data.guests).padStart(2, "0"),
  )

  // The hold box is driven only by the backend policy. Without a usable
  // holdUntil/graceMinutes (older backend) it is hidden entirely rather
  // than showing a hardcoded number of minutes.
  const holdUntilDate = data.holdPolicy ? new Date(data.holdPolicy.holdUntil) : null
  const showHoldPolicy =
    !!data.holdPolicy &&
    !!holdUntilDate &&
    !Number.isNaN(holdUntilDate.getTime()) &&
    Number.isFinite(data.holdPolicy.graceMinutes)
  const holdUntilLabel = showHoldPolicy
    ? new Intl.DateTimeFormat(t.locale, {
        timeZone: "Asia/Ho_Chi_Minh",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      }).format(holdUntilDate)
    : null

  const detailRows = [
    ...(data.id !== undefined
      ? [{ label: t.bookingPopupBookingId, value: `#${data.id}` }]
      : []),
    { label: t.fullName, value: data.name },
    { label: t.phoneNumber, value: data.phone },
    ...(data.email ? [{ label: t.email, value: data.email }] : []),
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg flex-col gap-3 overflow-hidden rounded-2xl p-5 shadow-layered-hover sm:p-6"
        onOpenAutoFocus={(event) => {
          // Land keyboard/screen-reader focus on the primary action
          // instead of the close button.
          event.preventDefault()
          confirmButtonRef.current?.focus({ preventScroll: true })
        }}
      >
        <DialogHeader className="shrink-0 items-center text-center sm:text-center">
          <motion.div
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
            className="grid h-11 w-11 place-items-center rounded-full bg-success/10 text-success ring-1 ring-success/30"
          >
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </motion.div>
          <DialogTitle className="text-2xl sm:text-3xl">{t.bookingPopupTitle}</DialogTitle>
          <DialogDescription className="max-w-sm leading-relaxed">
            {t.bookingPopupSubtitle}
          </DialogDescription>
          {data.status === "PENDING" && (
            <Badge variant="warning" className="mt-1">
              <Hourglass className="h-3.5 w-3.5" aria-hidden="true" />
              {t.bookingPopupStatusPending}
            </Badge>
          )}
        </DialogHeader>

        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1, duration: 0.4, ease: [0.2, 0.8, 0.2, 1] }}
          className="min-h-0 space-y-3 overflow-y-auto"
        >
          {/* Arrival time is the one thing the guest must not miss. */}
          <section
            aria-label={t.bookingPopupArrival}
            className="rounded-2xl border border-brass/50 bg-secondary/50 px-5 py-3 text-center"
          >
            <p className="flex items-center justify-center gap-2 font-body text-xs font-semibold uppercase tracking-[0.18em] text-brass-strong">
              <Clock className="h-4 w-4" aria-hidden="true" />
              {t.bookingPopupArrival}
            </p>
            <p className="mt-1 font-serif text-5xl font-semibold tabular-nums text-foreground">
              {data.time}
            </p>
            <p className="mt-1 text-base font-medium capitalize text-foreground sm:text-lg">
              {formattedDate}
            </p>
            <Badge variant="brass" className="mt-3 px-3.5 py-1 text-sm">
              <Users className="h-4 w-4" aria-hidden="true" />
              {guestsLabel}
            </Badge>
          </section>

          <section
            aria-labelledby="booking-popup-details-title"
            className="rounded-2xl border border-border/80 bg-card p-4"
          >
            <h3
              id="booking-popup-details-title"
              className="flex items-center gap-2 font-body text-xs font-semibold uppercase tracking-[0.18em] text-brass-strong"
            >
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              {t.bookingPopupDetailsTitle}
            </h3>
            <dl className="mt-2.5 grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm sm:gap-x-6">
              {detailRows.map((row) => (
                <div key={row.label} className="min-w-0">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="break-words font-medium tabular-nums text-foreground [overflow-wrap:anywhere]">
                    {row.value}
                  </dd>
                </div>
              ))}
              {data.note && (
                <div className="col-span-2 min-w-0">
                  <dt className="text-muted-foreground">{t.bookingPopupNote}</dt>
                  <dd className="break-words font-medium text-foreground [overflow-wrap:anywhere]">
                    {data.note}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {showHoldPolicy && holdUntilLabel && data.holdPolicy && (
            <section
              aria-labelledby="booking-popup-hold-title"
              className="rounded-2xl border border-warning/40 bg-warning/10 p-4"
            >
              <h3
                id="booking-popup-hold-title"
                className="flex items-center gap-2 font-body text-xs font-semibold uppercase tracking-[0.18em] text-warning-foreground"
              >
                <Hourglass className="h-4 w-4" aria-hidden="true" />
                {t.bookingPopupHoldTitle}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-foreground">
                {t.bookingPopupHoldUntil
                  .replace("{time}", holdUntilLabel)
                  .replace("{minutes}", String(data.holdPolicy.graceMinutes))}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-foreground">
                {data.holdPolicy.autoCancelEnabled
                  ? t.bookingPopupHoldAutoCancel
                  : t.bookingPopupHoldNoAutoCancel}
              </p>
            </section>
          )}
        </motion.div>

        <DialogFooter className="shrink-0 flex-col gap-3 sm:grid sm:grid-cols-2 sm:space-x-0">
          <Button
            ref={confirmButtonRef}
            type="button"
            size="lg"
            className="w-full active:scale-[0.98] sm:order-2"
            onClick={onConfirm}
          >
            {t.bookingPopupConfirm}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="w-full active:scale-[0.98] sm:order-1"
            onClick={onViewDetails}
          >
            {t.bookingPopupViewDetails}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
