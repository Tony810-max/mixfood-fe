import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Loader2, Lock, MapPin, Search } from "lucide-react";

/**
 * Delivery address, locked to the restaurant's delivery area:
 * - Tỉnh/Thành phố is DISABLED, fixed "Thành phố Đà Nẵng" (post-2025
 *   merger: Quảng Nam + Hội An are inside Đà Nẵng city).
 * - Khu vực: only Đà Nẵng (default) / Hội An / Quảng Nam.
 * - Phường/Xã: provinces.open-api.vn v2 ward list of Đà Nẵng (code 48),
 *   filtered per area below.
 * - Số nhà/đường: OpenStreetMap Nominatim suggestions scoped to the
 *   chosen area + ward, debounced.
 * Fields stack full-width so select text is never truncated.
 */

interface Ward {
  name: string;
  code: number;
}
interface Suggestion {
  place_id: number;
  display_name: string;
}

type Area = "danang" | "hoian" | "quangnam";

const AREAS: { value: Area; vi: string; en: string }[] = [
  { value: "danang", vi: "Đà Nẵng", en: "Da Nang" },
  { value: "hoian", vi: "Hội An", en: "Hoi An" },
  { value: "quangnam", vi: "Quảng Nam", en: "Quang Nam" },
];

/** Wards of pre-merger Đà Nẵng city. */
const DANANG_WARDS = new Set([
  "Phường Hải Vân",
  "Phường Liên Chiểu",
  "Phường Hòa Khánh",
  "Phường Thanh Khê",
  "Phường Hải Châu",
  "Phường Hòa Cường",
  "Phường Cẩm Lệ",
  "Phường Sơn Trà",
  "Phường An Hải",
  "Phường Ngũ Hành Sơn",
  "Phường An Khê",
  "Xã Bà Nà",
  "Phường Hòa Xuân",
  "Xã Hòa Vang",
  "Xã Hòa Tiến",
  "Đặc khu Hoàng Sa",
]);

/** Wards of pre-merger Hội An city (incl. Cù Lao Chàm = Tân Hiệp). */
const HOIAN_WARDS = new Set([
  "Phường Hội An",
  "Phường Hội An Tây",
  "Phường Hội An Đông",
  "Xã Tân Hiệp",
]);

const areaOfWard = (name: string): Area =>
  DANANG_WARDS.has(name) ? "danang" : HOIAN_WARDS.has(name) ? "hoian" : "quangnam";

const WARDS_API = "https://provinces.open-api.vn/api/v2/p/48?depth=2";

interface Props {
  idPrefix: string;
  inputClass: string;
  labelClass: string;
  error?: string;
  /** (vi, en) translator from the page. */
  s: (vi: string, en: string) => string;
  /** Formatted complete address, or "" while incomplete. */
  onChange: (formatted: string) => void;
}

const DeliveryAddressField = ({ idPrefix, inputClass, labelClass, error, s, onChange }: Props) => {
  const [area, setArea] = useState<Area>("danang");
  const [allWards, setAllWards] = useState<Ward[]>([]);
  const [ward, setWard] = useState<Ward | null>(null);
  const [street, setStreet] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [apiDown, setApiDown] = useState(false);
  const pickedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const areaLabel = AREAS.find((a) => a.value === area)?.vi ?? "Đà Nẵng";
  const wards = useMemo(
    () => allWards.filter((w) => areaOfWard(w.name) === area),
    [allWards, area],
  );

  useEffect(() => {
    let alive = true;
    fetch(WARDS_API)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: { wards?: Ward[] }) => {
        if (alive && Array.isArray(data.wards)) setAllWards(data.wards);
      })
      .catch(() => alive && setApiDown(true));
    return () => {
      alive = false;
    };
  }, []);

  const report = (nextStreet: string, nextWard: Ward | null, nextArea: Area) => {
    const label = AREAS.find((a) => a.value === nextArea)?.vi ?? "Đà Nẵng";
    if (nextStreet.trim() && nextWard) {
      onChangeRef.current(
        `${nextStreet.trim()}, ${nextWard.name}, ${label}, Thành phố Đà Nẵng`,
      );
    } else if (pickedRef.current && nextStreet.trim()) {
      onChangeRef.current(nextStreet.trim());
    } else {
      onChangeRef.current("");
    }
  };

  const chooseArea = (next: Area) => {
    setArea(next);
    setWard(null);
    pickedRef.current = false;
    report(street, null, next);
  };

  // Debounced street search scoped to the chosen area + ward.
  useEffect(() => {
    const query = street.trim();
    if (pickedRef.current || query.length < 4) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const context = [ward?.name, areaLabel, "Đà Nẵng"].filter(Boolean).join(", ");
        const url =
          "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=vn&q=" +
          encodeURIComponent(`${query}, ${context}`);
        const res = await fetch(url, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as Suggestion[];
        setSuggestions(Array.isArray(data) ? data : []);
        setOpen(true);
      } catch {
        setSuggestions([]);
      } finally {
        setSearching(false);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [street, ward, areaLabel]);

  const pickSuggestion = (item: Suggestion) => {
    const cleaned = item.display_name.replace(/,\s*(Việt Nam|Vietnam)\s*$/i, "");
    pickedRef.current = true;
    setStreet(cleaned);
    setSuggestions([]);
    setOpen(false);
    onChangeRef.current(cleaned);
  };

  const selectClass = `${inputClass} w-full appearance-none pr-10`;

  return (
    <div className="flex flex-col gap-3">
      {/* Province locked: delivery only inside Đà Nẵng city (incl. Hội An, Quảng Nam). */}
      <div>
        <label htmlFor={`${idPrefix}-province`} className={labelClass}>
          {s("Tỉnh / Thành phố *", "Province / City *")}
        </label>
        <div className="relative mt-1.5">
          <input
            id={`${idPrefix}-province`}
            type="text"
            value={s("Thành phố Đà Nẵng", "Da Nang City")}
            disabled
            readOnly
            aria-disabled="true"
            className={`${inputClass} w-full cursor-not-allowed pr-10 opacity-70`}
          />
          <Lock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        </div>
      </div>

      <div className="relative">
        <label htmlFor={`${idPrefix}-area`} className={labelClass}>
          {s("Khu vực *", "Area *")}
        </label>
        <select
          id={`${idPrefix}-area`}
          value={area}
          onChange={(e) => chooseArea(e.target.value as Area)}
          className={`${selectClass} mt-1.5`}
        >
          {AREAS.map((a) => (
            <option key={a.value} value={a.value}>
              {s(a.vi, a.en)}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 text-muted-foreground" />
      </div>

      <div className="relative">
        <label htmlFor={`${idPrefix}-ward`} className={labelClass}>
          {s("Phường / Xã *", "Ward / Commune *")}
        </label>
        <select
          id={`${idPrefix}-ward`}
          value={ward ? String(ward.code) : ""}
          disabled={wards.length === 0}
          onChange={(e) => {
            const found = wards.find((w) => String(w.code) === e.target.value) ?? null;
            setWard(found);
            report(street, found, area);
          }}
          className={`${selectClass} mt-1.5 disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <option value="">{s("Chọn phường / xã", "Select ward / commune")}</option>
          {wards.map((w) => (
            <option key={w.code} value={w.code}>
              {w.name}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 text-muted-foreground" />
      </div>

      <div className="relative">
        <label htmlFor={`${idPrefix}-address`} className={labelClass}>
          {s("Số nhà, đường *", "House number, street *")}
        </label>
        <div className="relative mt-1.5">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            id={`${idPrefix}-address`}
            type="text"
            autoComplete="street-address"
            value={street}
            onChange={(e) => {
              pickedRef.current = false;
              setStreet(e.target.value);
              report(e.target.value, ward, area);
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder={s(
              "Gõ số nhà, tên đường để chọn gợi ý…",
              "Type house number, street to pick a suggestion…",
            )}
            className={`${inputClass} w-full pl-9 pr-9`}
          />
          {searching && (
            <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>
        {open && suggestions.length > 0 && (
          <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-background shadow-layered">
            {suggestions.map((item) => (
              <li key={item.place_id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pickSuggestion(item)}
                  className="flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm leading-5 text-foreground transition hover:bg-primary/10"
                >
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  {item.display_name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {street.trim() && ward && (
        <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          {s("Địa chỉ giao:", "Deliver to:")} {street.trim()}, {ward.name}, {areaLabel},
          Thành phố Đà Nẵng
        </p>
      )}
      {apiDown && (
        <p className="text-xs leading-5 text-muted-foreground">
          {s(
            "Danh sách phường/xã đang tải chậm, bạn vẫn gõ số nhà, đường và chọn gợi ý được.",
            "Ward list is loading slowly; you can still type the street and pick a suggestion.",
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
      <p className="text-xs leading-5 text-muted-foreground">
        {s(
          "Phí ship và khả năng giao sẽ được nhân viên xác nhận qua điện thoại trước khi giao. Thanh toán COD khi nhận món.",
          "Staff will confirm the delivery fee and availability by phone before sending. Pay COD on arrival.",
        )}
      </p>
    </div>
  );
};

export default DeliveryAddressField;
