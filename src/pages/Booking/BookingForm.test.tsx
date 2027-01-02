import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/contexts/LanguageContext"
import { useAuth } from "@/contexts/AuthContext"
import { useCreateReservation } from "@/hooks/api/useReservations"
import { BookingForm } from "./BookingForm"

vi.mock("@/hooks/api/useReservations", () => ({ useCreateReservation: vi.fn() }))
vi.mock("@/contexts/AuthContext", () => ({ useAuth: vi.fn() }))
// Pin the restaurant clock so the date/time picker is deterministic:
// "today" is 10 Jan 2027 and every slot is bookable.
vi.mock("./utils/vietnamTime", () => ({
  vietnamToday: () => new Date(2027, 0, 10),
  isPastVietnamDate: () => false,
  minimumBookingTimeForDate: () => "09:00",
  isAtLeastAdvanceFromVietnamNow: () => true,
}))

const successResponse = {
  message: "Reservation created",
  reservation: {
    id: 123,
    name: "Nguyen Van A",
    phone: "0901234567",
    email: "a@example.com",
    reservationDate: "2027-01-10",
    reservationTime: "19:00:00",
    numberOfGuests: 4,
    note: "Window seat",
    status: "PENDING" as const,
    createdAt: "2027-01-02T03:00:00.000Z",
  },
  holdPolicy: {
    graceMinutes: 20,
    autoCancelEnabled: true,
    holdUntil: "2027-01-10T12:20:00.000Z",
    appliesToStatus: "PENDING" as const,
  },
}

const mutateAsync = vi.fn()

// Rendering the full booking form (calendar + popover) is heavy on CI.
vi.setConfig({ testTimeout: 30_000 })

const SuccessProbe = () => {
  const location = useLocation()
  return <div>{`success-page ${JSON.stringify(location.state)}`}</div>
}
const ProfileProbe = () => {
  const location = useLocation()
  return <div>{`profile-page ${location.pathname}${location.search}`}</div>
}

const show = () =>
  render(
    <LanguageProvider>
      <MemoryRouter initialEntries={["/booking"]}>
        <Routes>
          <Route path="/booking" element={<BookingForm />} />
          <Route path="/booking/success" element={<SuccessProbe />} />
          <Route path="/profile" element={<ProfileProbe />} />
        </Routes>
      </MemoryRouter>
    </LanguageProvider>,
  )

const fillAndSubmit = async () => {
  fireEvent.change(screen.getByPlaceholderText("Enter your full name"), {
    target: { value: "Nguyen Van A" },
  })
  fireEvent.change(screen.getByPlaceholderText("+84 xxx xxx xxx"), {
    target: { value: "0901234567" },
  })
  fireEvent.change(screen.getByPlaceholderText("your@email.com"), {
    target: { value: "a@example.com" },
  })
  // Guests: 1 -> 4
  const increase = screen.getByRole("button", { name: "Increase quantity" })
  fireEvent.click(increase)
  fireEvent.click(increase)
  fireEvent.click(increase)
  // Date is preset to 10 Jan 2027; pick 19:00 in the same popover.
  fireEvent.click(screen.getByRole("button", { name: "Date & Time" }))
  // Query the popover buttons directly: accessible-role scans over the
  // calendar DOM are very slow, and the day cells share the hour labels.
  const popoverButton = async (label: string) => {
    let found: HTMLButtonElement | undefined
    await waitFor(() => {
      found = [...document.querySelectorAll("button")].find(
        (button) =>
          button.textContent?.trim() === label &&
          button.className.includes("tabular-nums"),
      ) as HTMLButtonElement | undefined
      expect(found).toBeTruthy()
    })
    return found!
  }
  fireEvent.click(await popoverButton("19"))
  fireEvent.click(await popoverButton("00"))
  fireEvent.click(screen.getByRole("button", { name: "Done" }))
  fireEvent.click(screen.getByRole("button", { name: "Confirm Reservation" }))
}

beforeEach(() => {
  vi.resetAllMocks()
  document.cookie = "lang=en;path=/"
  // jsdom gaps used by Radix popover/scroll-area and the form's scroll hint.
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as typeof ResizeObserver
  Element.prototype.scrollIntoView = vi.fn()
  Element.prototype.hasPointerCapture = vi.fn(() => false)
  Element.prototype.setPointerCapture = vi.fn()
  Element.prototype.releasePointerCapture = vi.fn()

  vi.mocked(useCreateReservation).mockReturnValue({
    mutateAsync,
    isPending: false,
  } as unknown as ReturnType<typeof useCreateReservation>)
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    setUser: vi.fn(),
  } as unknown as ReturnType<typeof useAuth>)
})

afterEach(() => {
  cleanup()
  document.cookie = "lang=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/"
})

describe("BookingForm confirmation popup", () => {
  it("shows the popup on success and confirm navigates to the success page with id/email", async () => {
    mutateAsync.mockResolvedValue(successResponse)
    show()
    await fillAndSubmit()

    expect(await screen.findByText("Reservation successful!")).toBeInTheDocument()
    expect(screen.getByText("19:00")).toBeInTheDocument()
    expect(screen.getByText("04 guests")).toBeInTheDocument()
    expect(screen.getByText("#123")).toBeInTheDocument()
    expect(mutateAsync).toHaveBeenCalledTimes(1)
    expect(mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        reservationDate: "2027-01-10",
        reservationTime: "19:00",
        numberOfGuests: 4,
      }),
    )

    fireEvent.click(screen.getByRole("button", { name: "Confirm, I understand" }))
    const probe = await screen.findByText(/success-page/)
    expect(probe.textContent).toContain('"id":123')
    expect(probe.textContent).toContain('"email":"a@example.com"')
    expect(mutateAsync).toHaveBeenCalledTimes(1)
  })

  it("sends a guest from View booking details to the success page", async () => {
    mutateAsync.mockResolvedValue(successResponse)
    show()
    await fillAndSubmit()

    await screen.findByText("Reservation successful!")
    fireEvent.click(screen.getByRole("button", { name: "View booking details" }))
    expect(await screen.findByText(/success-page/)).toBeInTheDocument()
  })

  it("sends a logged-in guest from View booking details to profile reservations", async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: { id: 7, name: "Nguyen Van A", email: "a@example.com", role: "USER" },
      isAuthenticated: true,
      isLoading: false,
      setUser: vi.fn(),
    } as unknown as ReturnType<typeof useAuth>)
    mutateAsync.mockResolvedValue(successResponse)
    show()
    await fillAndSubmit()

    await screen.findByText("Reservation successful!")
    fireEvent.click(screen.getByRole("button", { name: "View booking details" }))
    expect(
      await screen.findByText("profile-page /profile?section=reservations"),
    ).toBeInTheDocument()
  })

  it("shows no popup when the API fails and keeps the form usable", async () => {
    mutateAsync.mockRejectedValue(new Error("server error"))
    show()
    await fillAndSubmit()

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1))
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Confirm Reservation" })).toBeEnabled(),
    )
    expect(screen.queryByText("Reservation successful!")).not.toBeInTheDocument()
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })

  it("falls back to typed values when an older backend returns only id and status", async () => {
    mutateAsync.mockResolvedValue({
      message: "Reservation created",
      reservation: { id: 99, status: "PENDING" },
    })
    show()
    await fillAndSubmit()

    expect(await screen.findByText("Reservation successful!")).toBeInTheDocument()
    expect(screen.getByText("#99")).toBeInTheDocument()
    expect(screen.getByText("Nguyen Van A")).toBeInTheDocument()
    expect(screen.getByText("04 guests")).toBeInTheDocument()
    // No holdPolicy from the old backend -> no invented hold box.
    expect(screen.queryByText("Table hold policy")).not.toBeInTheDocument()
  })

})
