import { useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2, MapPin, Search } from "lucide-react";

/**
 * Delivery address via public APIs instead of free typing:
 * - Tỉnh/Thành + Phường/Xã: provinces.open-api.vn v2 (post-2025 admin,
 *   no district level).
 * - Số nhà/đường: OpenStreetMap Nominatim search, nationwide (VN only),
 *   debounced. No area restriction — staff confirm delivery by phone.
 * If an API is unreachable the customer can still type the street and
 * pick province/ward when available; the formatted address is only
 * reported complete once street + ward + province are present (or a
 * Nominatim suggestion was picked).
 */

interface Province {
  name: string;
  code: number;
  wards?: Ward[];
}
interface Ward {
  name: string;
  code: number;
}
interface Suggestion {
  place_id: number;
  display_name: string;
}

const PROVINCES_API = "https://provinces.open-api.vn/api/v2";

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
  const [provinces, setProvinces] = useState<Province[]>([]);
  const [wards, setWards] = useState<Ward[]>([]);
  const [province, setProvince] = useState<Province | null>(null);
  const [ward, setWard] = useState<Ward | null>(null);
  const [street, setStreet] = useState("");
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const [apiDown, setApiDown] = useState(false);
  const pickedRef = useRef(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    let alive = true;
    fetch(`${PROVINCES_API}/`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data: Province[]) => {
        if (alive && Array.isArray(data)) setProvinces(data);
      })
      .catch(() => alive && setApiDown(true));
    return () => {
      alive = false;
    };
  }, []);

  const report = (nextStreet: string, nextWard: Ward | null, nextProvince: Province | null) => {
    if (nextStreet.trim() && nextWard && nextProvince) {
      onChangeRef.current(
        `${nextStreet.trim()}, ${nextWard.name}, ${nextProvince.name}`,
      );
    } else if (pickedRef.current && nextStreet.trim()) {
      onChangeRef.current(nextStreet.trim());
    } else {
      onChangeRef.current("");
    }
  };

  const chooseProvince = async (code: string) => {
    const found = provinces.find((p) => String(p.code) === code) ?? null;
    setProvince(found);
    setWard(null);
    setWards([]);
    report(street, null, found);
    if (!found) return;
    try {
      const res = await fetch(`${PROVINCES_API}/p/${found.code}?depth=2`);
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Province;
      setWards(data.wards ?? []);
    } catch {
      setApiDown(true);
    }
  };

  // Debounced nationwide street search (OpenStreetMap Nominatim).
  useEffect(() => {
    const query = street.trim();
    if (pickedRef.current || query.length < 4) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const context = [ward?.name, province?.name].filter(Boolean).join(", ");
        const q = context ? `${query}, ${context}` : query;
        const url =
          "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&countrycodes=vn&q=" +
          encodeURIComponent(q);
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
  }, [street, ward, province]);

  const pickSuggestion = (item: Suggestion) => {
    // Drop the trailing country for a cleaner stored address.
    const cleaned = item.display_name.replace(/,\s*(Việt Nam|Vietnam)\s*$/i, "");
    pickedRef.current = true;
    setStreet(cleaned);
    setSuggestions([]);
    setOpen(false);
    onChangeRef.current(cleaned);
  };

  const selectClass = `${inputClass} appearance-none pr-10`;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="relative">
          <label htmlFor={`${idPrefix}-province`} className={labelClass}>
            {s("Tỉnh / Thành phố *", "Province / City *")}
          </label>
          <select
            id={`${idPrefix}-province`}
            value={province ? String(province.code) : ""}
            onChange={(e) => void chooseProvince(e.target.value)}
            className={`${selectClass} mt-1.5`}
          >
            <option value="">{s("Chọn tỉnh / thành phố", "Select province / city")}</option>
            {provinces.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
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
            disabled={!province || wards.length === 0}
            onChange={(e) => {
              const found = wards.find((w) => String(w.code) === e.target.value) ?? null;
              setWard(found);
              report(street, found, province);
            }}
            className={`${selectClass} mt-1.5 disabled:cursor-not-allowed disabled:opacity-60`}
          >
            <option value="">
              {province
                ? s("Chọn phường / xã", "Select ward / commune")
                : s("Chọn tỉnh / thành trước", "Select province first")}
            </option>
            {wards.map((w) => (
              <option key={w.code} value={w.code}>
                {w.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute bottom-3 right-3 h-4 w-4 text-muted-foreground" />
        </div>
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
              report(e.target.value, ward, province);
            }}
            onFocus={() => suggestions.length > 0 && setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 150)}
            placeholder={s(
              "Gõ số nhà, tên đường để chọn gợi ý…",
              "Type house number, street to pick a suggestion…",
            )}
            className={`${inputClass} pl-9 pr-9`}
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

      {street.trim() && ward && province && (
        <p className="flex items-start gap-1.5 text-xs leading-5 text-muted-foreground">
          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
          {s("Địa chỉ giao:", "Deliver to:")} {street.trim()}, {ward.name}, {province.name}
        </p>
      )}
      {apiDown && (
        <p className="text-xs leading-5 text-muted-foreground">
          {s(
            "Danh sách tỉnh/phường đang tải chậm, bạn vẫn gõ số nhà, đường và chọn gợi ý được.",
            "Province/ward list is loading slowly; you can still type the street and pick a suggestion.",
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
