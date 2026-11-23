import type {
  BaseRecord,
  CreateParams,
  CrudFilter,
  CrudFilters,
  CrudSorting,
  CustomParams,
  DataProvider,
  DeleteOneParams,
  GetListParams,
  GetOneParams,
  UpdateParams,
} from '@refinedev/core';
import { adminApiUrl, apiRequest } from '../lib/http';

type ManageListResponse = {
  data?: BaseRecord[];
  meta?: { page?: number; pageSize?: number; total?: number };
};

function paramsFromFilters(filters: CrudFilters = []): Record<string, string | number | boolean> {
  const params: Record<string, string | number | boolean> = {};
  filters.forEach((filter: CrudFilter) => {
    if (!('field' in filter)) return;
    const value = filter.value;
    if (value === undefined || value === null || value === '') return;

    if (filter.field === 'q' || filter.operator === 'contains') {
      params.q = String(value);
    } else if (filter.field === 'createdAt' && filter.operator === 'gte') {
      params.dateFrom = String(value);
    } else if (filter.field === 'createdAt' && filter.operator === 'lte') {
      params.dateTo = String(value);
    } else if (typeof value === 'boolean') {
      params[filter.field] = value;
    } else {
      params[filter.field] = String(value);
    }
  });
  return params;
}

function sortFromSorters(sorters: CrudSorting = []): string {
  const first = sorters[0];
  if (!first) return 'createdAt:desc';
  const order = first.order === 'asc' ? 'asc' : 'desc';
  return `${first.field}:${order}`;
}

function unwrap(result: unknown): BaseRecord {
  if (result && typeof result === 'object' && 'data' in result) {
    const wrapped = result as { data?: unknown };
    if (wrapped.data && typeof wrapped.data === 'object') return wrapped.data as BaseRecord;
  }
  return (result ?? {}) as BaseRecord;
}

export const dataProvider: DataProvider = {
  getApiUrl: () => adminApiUrl('/').toString(),

  getList: async <TData extends BaseRecord = BaseRecord>(params: GetListParams) => {
    const { resource, pagination, filters, sorters } = params;
    if (resource !== 'submissions') {
      const result = await apiRequest<unknown>(`/api/manage/${resource}`, {
        params: paramsFromFilters(filters),
      });
      const wrapped = result as { data?: unknown; meta?: { total?: number } } | null;
      const rows = Array.isArray(result) ? result : wrapped?.data;
      const list = (rows ?? []) as BaseRecord[];
      return { data: list as TData[], total: wrapped?.meta?.total ?? list.length };
    }

    const result = await apiRequest<ManageListResponse>('/api/manage/submissions', {
      params: {
        page: pagination?.current ?? 1,
        pageSize: pagination?.pageSize ?? 25,
        sort: sortFromSorters(sorters),
        ...paramsFromFilters(filters),
      },
    });
    const list = (result.data ?? []) as TData[];
    return {
      data: list,
      total: result.meta?.total ?? list.length,
    };
  },

  getOne: async <TData extends BaseRecord = BaseRecord>(params: GetOneParams) => {
    const { resource, id } = params;
    const result = await apiRequest<unknown>(`/api/manage/${resource}/${id}`);
    return { data: unwrap(result) as TData };
  },

  create: async <TData extends BaseRecord = BaseRecord, TVariables = {}>(
    params: CreateParams<TVariables>,
  ) => {
    const { resource, variables } = params;
    const result = await apiRequest<unknown>(`/api/manage/${resource}`, {
      method: 'POST',
      payload: variables,
    });
    return { data: unwrap(result) as TData };
  },

  update: async <TData extends BaseRecord = BaseRecord, TVariables = {}>(
    params: UpdateParams<TVariables>,
  ) => {
    const { resource, id, variables } = params;
    const result = await apiRequest<unknown>(`/api/manage/${resource}/${id}`, {
      method: 'PATCH',
      payload: variables,
    });
    return { data: unwrap(result) as TData };
  },

  deleteOne: async <TData extends BaseRecord = BaseRecord, TVariables = {}>(
    params: DeleteOneParams<TVariables>,
  ) => {
    const { resource, id, variables } = params;
    const result = await apiRequest<unknown>(`/api/manage/${resource}/${id}`, {
      method: 'DELETE',
      payload: variables,
    });
    return { data: unwrap(result) as TData };
  },

  custom: async <
    TData extends BaseRecord = BaseRecord,
    TQuery = unknown,
    TPayload = unknown,
  >(params: CustomParams<TQuery, TPayload>) => {
    const { url, method, payload, query } = params;
    const path = url.startsWith('/') ? url : `/api/manage/${url}`;
    const upper = method.toUpperCase() as 'GET' | 'POST' | 'PATCH' | 'DELETE';
    const result = await apiRequest<unknown>(path, {
      method: upper,
      payload,
      params: query as Record<string, string | number | boolean | undefined>,
    });
    if (result && typeof result === 'object' && 'data' in result) {
      return { data: (result as { data: TData }).data };
    }
    return { data: unwrap(result) as TData };
  },
};
