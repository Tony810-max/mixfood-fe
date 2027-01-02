import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { LanguageProvider } from "@/contexts/LanguageContext"
import {
  BookingConfirmationDialog,
  type BookingConfirmationData,
} from "./BookingConfirmationDialog"

const baseData: BookingConfirmationData = {
  id: 123,
  name: "Nguyen Van A",
  phone: "0901234567",
  email: "a@example.com",
  date: "2027-01-10",
  time: "19:00",
  guests: 4,
  note: "Window seat",
  status: "PENDING",
  holdPolicy: {
    graceMinutes: 20,
    autoCancelEnabled: true,
    // 19:20 in Asia/Ho_Chi_Minh — deliberately not 15 minutes, so the test
    // proves the popup reads the backend values instead of hardcoding.
    holdUntil: "2027-01-10T12:20:00.000Z",
    appliesToStatus: "PENDING",
  },
}

const show = (
  data: BookingConfirmationData = baseData,
  handlers: Partial<{
    onOpenChange: (open: boolean) => void
    onConfirm: () => void
    onViewDetails: () => void
  }> = {},
) =>
  render(
    <LanguageProvider>
      <BookingConfirmationDialog
        open
        data={data}
        onOpenChange={handlers.onOpenChange ?? vi.fn()}
        onConfirm={handlers.onConfirm ?? vi.fn()}
        onViewDetails={handlers.onViewDetails ?? vi.fn()}
      />
    </LanguageProvider>,
  )

afterEach(() => {
  cleanup()
  document.cookie = "lang=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/"
})

describe("BookingConfirmationDialog", () => {
  it("shows the Vietnamese confirmation with highlighted arrival time and guests", () => {
    document.cookie = "lang=vn;path=/"
    show()

    expect(screen.getByRole("dialog")).toBeInTheDocument()
    expect(screen.getByText("Đặt bàn thành công!")).toBeInTheDocument()
    expect(
      screen.getByText(/Yêu cầu của bạn đã được gửi\. Nhà hàng sẽ xác nhận/),
    ).toBeInTheDocument()
    expect(screen.getByText("Đang chờ xác nhận")).toBeInTheDocument()

    // Arrival highlight + guest badge
    expect(screen.getByText("19:00")).toBeInTheDocument()
    expect(screen.getByText(/10 tháng 1, 2027/)).toBeInTheDocument()
    expect(screen.getByText("04 khách")).toBeInTheDocument()

    // Grouped secondary fields
    expect(screen.getByText("#123")).toBeInTheDocument()
    expect(screen.getByText("Nguyen Van A")).toBeInTheDocument()
    expect(screen.getByText("0901234567")).toBeInTheDocument()
    expect(screen.getByText("a@example.com")).toBeInTheDocument()
    expect(screen.getByText("Window seat")).toBeInTheDocument()
  })

  it("renders the hold policy from backend values, including auto-cancel wording", () => {
    document.cookie = "lang=vn;path=/"
    show()

    expect(screen.getByText("Chính sách giữ bàn")).toBeInTheDocument()
    expect(screen.getByText(/giữ đến .*19:20.*\(20 phút sau giờ đặt bàn\)/)).toBeInTheDocument()
    expect(screen.queryByText(/15 phút/)).not.toBeInTheDocument()
    expect(
      screen.getByText(/vẫn đang chờ xác nhận sau thời gian trên, đặt bàn có thể bị hủy tự động/),
    ).toBeInTheDocument()
  })

  it("does not claim auto-cancel when the backend disables it", () => {
    document.cookie = "lang=vn;path=/"
    show({
      ...baseData,
      holdPolicy: { ...baseData.holdPolicy!, autoCancelEnabled: false },
    })

    expect(screen.getByText(/Vui lòng đến đúng giờ/)).toBeInTheDocument()
    expect(screen.queryByText(/hủy tự động/)).not.toBeInTheDocument()
  })

  it("hides the hold box when an older backend sends no holdPolicy", () => {
    document.cookie = "lang=vn;path=/"
    const { holdPolicy: _holdPolicy, ...withoutPolicy } = baseData
    show(withoutPolicy)

    expect(screen.getByText("Đặt bàn thành công!")).toBeInTheDocument()
    expect(screen.queryByText("Chính sách giữ bàn")).not.toBeInTheDocument()
  })

  it("hides email and note rows when they are absent", () => {
    document.cookie = "lang=en;path=/"
    const { email: _email, note: _note, ...withoutOptional } = baseData
    show(withoutOptional)

    expect(screen.queryByText("a@example.com")).not.toBeInTheDocument()
    expect(screen.queryByText("Window seat")).not.toBeInTheDocument()
  })

  it("shows the English confirmation and wires both buttons", () => {
    document.cookie = "lang=en;path=/"
    const onConfirm = vi.fn()
    const onViewDetails = vi.fn()
    show(baseData, { onConfirm, onViewDetails })

    expect(screen.getByText("Reservation successful!")).toBeInTheDocument()
    expect(screen.getByText("04 guests")).toBeInTheDocument()
    expect(screen.getByText(/held until .*19:20.*\(20 minutes after/)).toBeInTheDocument()
    expect(screen.getByText(/may be cancelled automatically/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Confirm, I understand" }))
    expect(onConfirm).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole("button", { name: "View booking details" }))
    expect(onViewDetails).toHaveBeenCalledTimes(1)
  })

  it("reports close through onOpenChange without confirming", () => {
    document.cookie = "lang=vn;path=/"
    const onOpenChange = vi.fn()
    const onConfirm = vi.fn()
    show(baseData, { onOpenChange, onConfirm })

    fireEvent.click(screen.getByRole("button", { name: /Đóng|Close/ }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it("renders nothing without booking data", () => {
    document.cookie = "lang=vn;path=/"
    render(
      <LanguageProvider>
        <BookingConfirmationDialog
          open
          data={null}
          onOpenChange={vi.fn()}
          onConfirm={vi.fn()}
          onViewDetails={vi.fn()}
        />
      </LanguageProvider>,
    )
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  })
})
