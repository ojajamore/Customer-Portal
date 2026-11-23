import { useEffect, useState } from 'react';
import { apiRequest } from './http';

export type ManageOptions = {
  type: string[];
  status: string[];
  priority: string[];
  statusTransitions: Record<string, string[]>;
};

const EMPTY: ManageOptions = {
  type: [],
  status: [],
  priority: [],
  statusTransitions: {},
};

export const useManageOptions = (): ManageOptions => {
  const [options, setOptions] = useState<ManageOptions>(EMPTY);

  useEffect(() => {
    let active = true;
    apiRequest<ManageOptions>('/api/manage/options')
      .then((result) => {
        if (active) setOptions(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return options;
};

export type Category = { id: string; name: string; slug?: string };

export const useCategories = (): Category[] => {
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    let active = true;
    apiRequest<Category[]>('/api/manage/categories')
      .then((result) => {
        if (active) setCategories(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  return categories;
};

export const toOptions = (values: string[] = []): { value: string; label: string }[] =>
  values.map((value) => ({
    value,
    label: value.replace(/_/g, ' ').replace(/^./, (letter) => letter.toUpperCase()),
  }));

export const labelFor = (
  values: { value: string; label: string }[],
  value?: string | null,
): string => values.find((option) => option.value === value)?.label ?? value ?? '—';
