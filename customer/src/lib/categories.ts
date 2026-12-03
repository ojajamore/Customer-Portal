import { useEffect, useState } from 'react';
import { apiOrigin } from './api';

export type Category = { id: string; name: string; slug: string };

const CACHE_KEY = 'yvos.categories.v3';

const FALLBACK: Category[] = [
  { id: 'cosmetics', name: 'Cosmetics', slug: 'cosmetics' },
  { id: 'household-and-cleaning', name: 'Household and Cleaning', slug: 'household-and-cleaning' },
  { id: 'tissues', name: 'Tissues', slug: 'tissues' },
  { id: 'toiletries-and-dishwashing', name: 'Toiletries and Dishwashing', slug: 'toiletries-and-dishwashing' },
  { id: 'baby-care-products', name: 'Baby Care Products', slug: 'baby-care-products' },
  { id: 'appliances', name: 'Appliances', slug: 'appliances' },
  { id: 'perfumes', name: 'Perfumes', slug: 'perfumes' },
  { id: 'spices-and-condiment', name: 'Spices and Condiment', slug: 'spices-and-condiment' },
  { id: 'beer', name: 'Beer', slug: 'beer' },
  { id: 'assorted-malt-drink', name: 'Assorted Malt Drink', slug: 'assorted-malt-drink' },
  { id: 'tiger-nut', name: 'Tiger Nut', slug: 'tiger-nut' },
  { id: 'ice-cream', name: 'Ice Cream', slug: 'ice-cream' },
  { id: 'farm-market', name: 'Farm Market', slug: 'farm-market' },
  { id: 'yoghurt', name: 'Yoghurt', slug: 'yoghurt' },
  { id: 'water-and-drinks', name: 'Water and Drinks', slug: 'water-and-drinks' },
  { id: 'wine-and-liquor', name: 'Wine and Liquor', slug: 'wine-and-liquor' },
  { id: 'drinks-and-juice', name: 'Drinks and Juice', slug: 'drinks-and-juice' },
  { id: 'soft-drinks', name: 'Soft Drinks', slug: 'soft-drinks' },
  { id: 'beverages', name: 'Beverages', slug: 'beverages' },
  { id: 'breakfast-and-cereal', name: 'Breakfast and Cereal', slug: 'breakfast-and-cereal' },
  { id: 'nuts-and-chips', name: 'Nuts and Chips', slug: 'nuts-and-chips' },
  { id: 'biscuits', name: 'Biscuits', slug: 'biscuits' },
  { id: 'bakery', name: 'Bakery', slug: 'bakery' },
  { id: 'other', name: 'Other', slug: 'other' },
];

function isCategoryList(value: unknown): value is Category[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        typeof item.slug === 'string',
    )
  );
}

export function cachedCategories(): Category[] | null {
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCategoryList(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveCategories(categories: Category[]): void {
  try {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(categories));
  } catch {
    return;
  }
}

export function useCategories() {
  const cached = cachedCategories();
  const [categories, setCategories] = useState<Category[]>(cached ?? FALLBACK);
  const [fromCache, setFromCache] = useState(Boolean(cached));

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);

    fetch(`${apiOrigin()}/api/public/categories`, {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then((response) => {
        if (!response.ok) throw new Error('category request failed');
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (!isCategoryList(value)) return;
        saveCategories(value);
        setCategories(value);
        setFromCache(false);
      })
      .catch(() => undefined)
      .finally(() => window.clearTimeout(timer));

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, []);

  return { categories, fromCache };
}
