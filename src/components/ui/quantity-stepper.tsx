
import { useUiText } from '@/contexts/LanguageContext';
import * as React from "react";
import { Minus, Plus } from "lucide-react";

import { clamp } from "@fatdevcon/precisekit/math";
import { cn } from "@/lib/utils";

export interface QuantityStepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
  className?: string;
  size?: "sm" | "default";
}

/**
 * Quantity stepper — a single bordered pill housing decrement/value/increment,
 * built on lucide icons instead of raw "−"/"+" glyphs so both buttons align
 * on the same baseline (two separate circles with a bare minus character was
 * the source of the visual misalignment this replaces).
 *
 * Three equal grid columns (button / value / button) so the number sits at
 * the exact visual centre of the pill at every size — with unequal segment
 * widths the dark increment segment made the value look left-of-centre.
 */
export const QuantityStepper = React.forwardRef<HTMLDivElement, QuantityStepperProps>(
  ({ value, onChange, min = 0, max = 99, disabled, className, size = "default" }, ref) => {
  const ui = useUiText();
    const dec = () => onChange(clamp(value - 1, min, max));
    const inc = () => onChange(clamp(value + 1, min, max));
    const height = size === "sm" ? "h-9" : "h-10";
    const columns = size === "sm"
      ? "grid-cols-[2.25rem_2.25rem_2.25rem]"
      : "grid-cols-[2.5rem_2.5rem_2.5rem]";
    const iconSize = size === "sm" ? "w-3 h-3" : "w-3.5 h-3.5";

    return (
      <div
        ref={ref}
        role="group"
        aria-label={ui("Số lượng")}
        className={cn(
          "inline-grid items-stretch rounded-full border border-border bg-card overflow-hidden",
          columns,
          height,
          className,
        )}
      >
        <button
          type="button"
          onClick={dec}
          disabled={disabled || value <= min}
          aria-label={ui("Giảm số lượng")}
          className="flex h-full w-full items-center justify-center text-foreground transition-colors hover:bg-muted disabled:opacity-30 disabled:pointer-events-none"
        >
          <Minus className={iconSize} />
        </button>
        <span className="flex h-full w-full items-center justify-center text-center text-sm font-semibold tabular-nums select-none">
          {value}
        </span>
        <button
          type="button"
          onClick={inc}
          disabled={disabled || value >= max}
          aria-label={ui("Tăng số lượng")}
          className="flex h-full w-full items-center justify-center bg-primary text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-30 disabled:pointer-events-none"
        >
          <Plus className={iconSize} />
        </button>
      </div>
    );
  },
);
QuantityStepper.displayName = "QuantityStepper";
