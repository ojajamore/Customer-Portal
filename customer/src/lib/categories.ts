import { useEffect, useState } from 'react';
import { apiOrigin } from './api';

export type Category = { id: string; name: string; slug: string };

const CACHE_KEY = 'yvos.categories.v1';

const FALLBACK: Category[] = [
  { id: 'fruit-vegetables', name: 'Fruit & Vegetables', slug: 'fruit-vegetables' },
  { id: 'bakery', name: 'Bakery', slug: 'bakery' },
  { id: 'dairy-eggs', name: 'Dairy & Eggs', slug: 'dairy-eggs' },
  { id: 'meat-fish', name: 'Meat & Fish', slug: 'meat-fish' },
  { id: 'frozen-foods', name: 'Frozen Foods', slug: 'frozen-foods' },
  { id: 'pantry', name: 'Pantry', slug: 'pantry' },
  { id: 'drinks', name: 'Drinks', slug: 'drinks' },
  { id: 'household', name: 'Household', slug: 'household' },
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

    fetch(`${apiOrigin()}/api/public/categories`, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('category request failed');
        return response.json() as Promise<unknown>;
      })
      .then((value) => {
        if (!isCategoryList(value) || value.length === 0) return;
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
