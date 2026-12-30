import { useSiteCopy } from "@/components/brand/copy";
import { useLanguage } from "@/contexts/LanguageContext";
import { cn } from "@/lib/utils";
import { motion } from "framer-motion";

interface LanguageToggleProps {
  variant?: "desktop" | "mobile" | "compact";
}

const OPTIONS = [
  { code: "en", label: "EN" },
  { code: "vn", label: "VI" },
] as const;

/** EN / VI segmented control. The sliding thumb is the only animated part (transform only).
 * `compact` is a slim pill for dense headers (e.g. QR table ordering), sized to sit
 * next to the small online badge instead of towering over it. */
const LanguageToggle = ({ variant = "desktop" }: LanguageToggleProps) => {
  const { lang, setLang } = useLanguage();
  const copy = useSiteCopy();
  const mobile = variant === "mobile";
  const compact = variant === "compact";

  return (
    <div
      role="group"
      aria-label={copy.language}
      className={cn(
        "relative inline-flex items-center border border-border bg-secondary",
        compact ? "rounded-full p-0.5" : mobile ? "rounded-xl p-1" : "rounded-xl p-0.5",
      )}
    >
      <motion.span
        aria-hidden="true"
        className={cn("absolute bg-card shadow-layered", compact ? "rounded-full" : "rounded-lg", mobile ? "inset-y-1 left-1 w-[calc(50%-0.25rem)]" : "inset-y-0.5 left-0.5 w-[calc(50%-0.125rem)]")}
        initial={false}
        animate={{ x: lang === "en" ? "0%" : "100%" }}
        transition={{ type: "spring", stiffness: 500, damping: 36 }}
      />
      {OPTIONS.map((option) => (
        <button
          key={option.code}
          type="button"
          aria-pressed={lang === option.code}
          onClick={() => setLang(option.code)}
          className={cn(
            "relative z-10 grid place-items-center font-semibold tracking-wide transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact
              ? "min-h-7 min-w-9 rounded-full px-2.5 text-[11px]"
              : mobile
                ? "min-h-11 min-w-16 rounded-lg px-5 text-sm"
                : "min-h-10 min-w-11 rounded-lg px-3 text-xs",
            lang === option.code ? "text-primary" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
};

export default LanguageToggle;

