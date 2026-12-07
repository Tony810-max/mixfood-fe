import type { MenuItem } from "@/types";

/** A dish counts as "new" for this long after it was created. */
export const NEW_DISH_WINDOW_DAYS = 30;
/** Maximum number of new dishes shown on the homepage. */
export const NEW_DISH_MAX_ITEMS = 8;

const NEW_DISH_WINDOW_MS = NEW_DISH_WINDOW_DAYS * 24 * 60 * 60 * 1000;

export const isNewMenuItem = (item: MenuItem): boolean => {
  if (!item.createdAt) return false;
  const createdAt = Date.parse(item.createdAt);
  if (Number.isNaN(createdAt)) return false;
  const age = Date.now() - createdAt;
  return age >= 0 && age <= NEW_DISH_WINDOW_MS;
};

/**
 * A dish without a price yet (price 0 — the admin form and the backend both
 * accept 0) is shown as "coming soon" instead of a price.
 */
export const isComingSoonMenuItem = (item: MenuItem): boolean => item.price === 0;

export const getNewMenuItems = (items: MenuItem[]): MenuItem[] =>
  items
    .filter(isNewMenuItem)
    .sort((a, b) => Date.parse(b.createdAt ?? "") - Date.parse(a.createdAt ?? ""))
    .slice(0, NEW_DISH_MAX_ITEMS);
