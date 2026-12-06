import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "@/contexts/LanguageContext";
import { useMenuItems } from "@/hooks/api/useMenu";
import { getNewMenuItems } from "@/utils/menu";
import { ROUTES } from "@/utils/const";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./SectionHeading";
import MenuItemCard from "@/pages/Menu/components/Menu";

/**
 * New dishes slider on the homepage. Shows dishes created in the last 30
 * days (newest first, at most 8). At least 2 cards are visible on mobile,
 * 3 from the md breakpoint, 4 from xl. The section hides itself while
 * loading, on error, or when there is nothing new to show.
 */
const NewDishes = () => {
  const { lang, t } = useLanguage();
  const { data: items, isLoading, error } = useMenuItems();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateArrows = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateArrows();
    window.addEventListener("resize", updateArrows);
    return () => window.removeEventListener("resize", updateArrows);
  }, [updateArrows, items]);

  const scrollByCard = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const first = el.firstElementChild as HTMLElement | null;
    const gap = Number.parseFloat(getComputedStyle(el).columnGap || "0") || 0;
    const step = (first?.offsetWidth ?? el.clientWidth) + gap;
    el.scrollBy({ left: direction * step, behavior: "smooth" });
  };

  const newItems = getNewMenuItems(items ?? []);
  if (isLoading || error || newItems.length === 0) return null;

  return (
    <section id="new-dishes" aria-labelledby="new-dishes-title" className="scroll-mt-24 bg-background py-16 md:py-24">
      <div className="page-container">
        <SectionHeading
          titleId="new-dishes-title"
          eyebrow={t.newDishesEyebrow}
          title={t.newDishesTitle}
          description={t.newDishesDesc}
          className="mb-10 md:mb-14"
          action={
            <div className="flex items-center gap-3">
              <Button asChild variant="link" className="min-h-11 gap-2 px-0 text-base">
                <Link to={ROUTES.MENU}>
                  {t.viewMenu}
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
              {(canPrev || canNext) && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="rounded-full"
                    disabled={!canPrev}
                    onClick={() => scrollByCard(-1)}
                    aria-label={t.menuPrevious}
                  >
                    <ChevronLeft aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="rounded-full"
                    disabled={!canNext}
                    onClick={() => scrollByCard(1)}
                    aria-label={t.menuNext}
                  >
                    <ChevronRight aria-hidden="true" />
                  </Button>
                </div>
              )}
            </div>
          }
        />
        <div
          ref={scrollerRef}
          onScroll={updateArrows}
          className="flex gap-3 overflow-x-auto py-2 [scroll-snap-type:x_mandatory] [scrollbar-width:none] md:gap-5 xl:gap-6 [&::-webkit-scrollbar]:hidden"
        >
          {newItems.map((item, index) => (
            <div
              key={item.id}
              className="w-[calc(50%-6px)] shrink-0 snap-start md:w-[calc(33.333%-13.33px)] xl:w-[calc(25%-18px)]"
            >
              <MenuItemCard item={item} lang={lang} index={index} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default NewDishes;
