import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Info } from "lucide-react";
import { Link } from "react-router-dom";
import { useSiteCopy } from "@/components/brand/copy";
import { Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/LanguageContext";
import type { MenuItem } from "@/types";
import { ROUTES } from "@/utils/const";
import { isComingSoonMenuItem, isNewMenuItem } from "@/utils/menu";
import { formatPrice } from "../../utils/const";
import TagBadge from "../TagBadge";

/** Production branded placeholder shown when a dish has no real photo. */
const FALLBACK_IMAGE = "/image-blank.png";

const DishPlaceholder = ({ label, className = "" }: { label: string; className?: string }) => (
  <span className={`relative block overflow-hidden bg-[#1c0f08] ${className}`}>
    <img src={FALLBACK_IMAGE} alt="" aria-hidden="true" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
    <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-t from-black/70 to-transparent" />
    <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
      {label}
    </span>
  </span>
);


/**
 * Dish photo with branded placeholder behind it. Broken or slow images
 * (error, or not loaded within 4s) fall back to the blank logo cover with
 * the "image updating" label instead of a beige strip.
 */
const DishImage = ({ src, alt, label, className = "" }: {
  src?: string;
  alt: string;
  label: string;
  className?: string;
}) => {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
    if (!src) return;
    const slowTimer = window.setTimeout(() => {
      setLoaded((isLoaded) => {
        if (!isLoaded) setFailed(true);
        return isLoaded;
      });
    }, 4000);
    return () => window.clearTimeout(slowTimer);
  }, [src]);

  if (!src || failed) return <DishPlaceholder label={label} className={className} />;
  return (
    <span className={`relative block overflow-hidden ${className}`}>
      {!loaded && <DishPlaceholder label={label} className="absolute inset-0 size-full" />}
      <img
        src={src}
        alt={alt}
        width={640}
        height={480}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`absolute inset-0 size-full object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
      />
    </span>
  );
};

/**
 * Prominent red pill marking a recently added dish. A plain span (not the
 * Badge component) so it stays valid phrasing content inside the card button.
 */
const NewBadge = ({ label }: { label: string }) => (
  <span className="inline-flex items-center rounded-full border border-transparent bg-destructive px-2.5 py-1 text-xs font-semibold text-destructive-foreground shadow-sm">
    {label}
  </span>
);

const MenuItemCard = ({ item, lang, index, categoryName }: {
  item: MenuItem;
  lang: "en" | "vn";
  index: number;
  categoryName?: string;
}) => {
  const copy = useSiteCopy();
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemName = item.name[lang] || item.name.en || item.name.vn;
  const isNew = isNewMenuItem(item);
  const isComingSoon = isComingSoonMenuItem(item);
  const priceText = isComingSoon ? t.comingSoon : formatPrice(item.price);
  const priceClass = isComingSoon ? "text-brass-strong" : "text-primary";
  const description = item.description?.[lang]?.trim()
    || item.description?.[lang === "vn" ? "en" : "vn"]?.trim();
  const detailsLabel = copy.viewDetails;

  return (
    <>
      <Reveal className="h-full" delay={Math.min(index * 0.04, 0.2)} duration={0.4} y={12}>
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label={detailsLabel + ": " + itemName}
          aria-haspopup="dialog"
          className="group card-lift flex h-full w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card text-left shadow-layered hover:border-brass/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-secondary">
            <DishImage src={item.image} alt={itemName} label={copy.dishImagePending} className="size-full" />
            {(isNew || !!item.tags?.length) && (
              <div className="absolute left-2 top-2 flex max-w-[calc(100%-1rem)] flex-wrap gap-1 sm:left-3 sm:top-3">
                {isNew && <NewBadge label={t.newDishTag} />}
                {item.tags?.slice(0, 2).map((tag) => <TagBadge key={tag} tag={tag} lang={lang} />)}
              </div>
            )}
          </div>
          <div className="flex w-full flex-1 flex-col gap-3 p-3.5 sm:p-4">
            <span title={itemName} className="line-clamp-2 min-w-0 break-words [overflow-wrap:anywhere] font-serif text-base font-semibold leading-snug text-foreground sm:text-lg">{itemName}</span>
            <span className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-3">
              <span className={`font-serif text-base font-semibold tabular-nums ${priceClass} sm:text-lg`}>{priceText}</span>
              <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-brass-strong transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </span>
          </div>
        </button>
      </Reveal>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          onOpenAutoFocus={(event) => { event.preventDefault(); titleRef.current?.focus({ preventScroll: true }); }}
          onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus({ preventScroll: true }); }}
          className="w-[calc(100%-1.5rem)] max-w-4xl gap-0 overflow-hidden rounded-2xl border-0 bg-card p-0 sm:rounded-2xl [&>button]:right-3 [&>button]:top-3 [&>button]:z-10 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:border [&>button]:border-border [&>button]:bg-card [&>button]:opacity-100 [&>button]:shadow-sm"
        >
          <div className="grid max-h-[calc(100dvh-2rem)] grid-cols-[minmax(0,1fr)] overflow-y-auto md:grid-cols-[repeat(2,minmax(0,1fr))]">
            <DishImage src={item.image} alt={itemName} label={copy.dishImagePending} className="aspect-[4/3] w-full md:sticky md:top-0 md:self-start" />
            <div className="flex min-w-0 flex-col p-5 sm:p-8 md:pt-14">
              <p className="eyebrow mb-3 break-words [overflow-wrap:anywhere]">{categoryName || "Mix Food"}</p>
              <DialogTitle ref={titleRef} tabIndex={-1} className="font-serif text-2xl font-semibold leading-tight focus:outline-none sm:text-3xl">{itemName}</DialogTitle>
              <p className={`mt-4 break-words font-serif text-3xl font-semibold tabular-nums ${priceClass}`}>{priceText}</p>
              {(isNew || !!item.tags?.length) && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {isNew && <NewBadge label={t.newDishTag} />}
                  {item.tags?.map((tag) => <TagBadge key={tag} tag={tag} lang={lang} />)}
                </div>
              )}
              <span aria-hidden="true" className="brass-rule my-6 w-12" />
              <h3 className="mb-2 font-body text-sm font-semibold">{copy.aboutDish}</h3>
              {description ? (
                <DialogDescription className="whitespace-pre-line break-words text-sm leading-7 [overflow-wrap:anywhere]">
                  {description}
                </DialogDescription>
              ) : (
                <DialogDescription className="rounded-xl border border-dashed border-border bg-secondary/50 px-4 py-3 text-sm italic leading-7 text-muted-foreground">
                  {copy.descriptionPending}
                </DialogDescription>
              )}
              <div className="mb-6 mt-5 flex items-start gap-2.5 rounded-xl bg-secondary/70 p-3.5 text-xs leading-5 text-muted-foreground">
                <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-brass-strong" />
                <p className="min-w-0 break-words">{copy.allergyNote}</p>
              </div>
              <Button asChild size="lg" className="mt-auto">
                <Link to={ROUTES.BOOKING} onClick={() => setOpen(false)}>
                  {copy.reserveForDish}
                  <ArrowUpRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default MenuItemCard;
