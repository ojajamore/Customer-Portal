import { useEffect, useMemo, useState } from 'react';
import { useTable } from '@refinedev/antd';
import type { CrudFilter } from '@refinedev/core';
import {
  DatePicker,
  Empty,
  Input,
  message,
  Select,
  Space,
  Table,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import SubmissionDrawer from '../components/SubmissionDrawer';
import { formatDateTime } from '../lib/datetime';
import { labelFor, toOptions, useCategories, useManageOptions } from '../lib/options';

type Submission = {
  id: string;
  documentId?: string;
  reference?: string;
  type?: string;
  status?: string;
  priority?: string;
  category?: string | null;
  productName?: string | null;
  createdAt?: string;
};

const filterValue = (filters: CrudFilter[], field: string): unknown =>
  filters.find((filter) => 'field' in filter && filter.field === field && filter.operator !== 'gte' && filter.operator !== 'lte')
    ?.value;

export default function SubmissionsPage() {
  const options = useManageOptions();
  const categories = useCategories();
  const [selectedId, setSelectedId] = useState<string>();
  const { tableProps, filters, setFilters, current, pageSize, setCurrent, setPageSize, tableQueryResult } =
    useTable<Submission>({
      resource: 'submissions',
      syncWithLocation: true,
      initialSorter: [{ field: 'createdAt', order: 'desc' }],
      errorNotification: false,
    });

  useEffect(() => {
    if (tableQueryResult.isError) message.error('Submissions could not be loaded.');
  }, [tableQueryResult.isError]);

  const setFilter = (field: string, value: unknown, operator = 'eq'): void => {
    setFilters((previous) => [
      ...previous.filter(
        (filter) =>
          !('field' in filter) ||
          filter.field !== field ||
          (field === 'createdAt' && (filter.operator === 'gte' || filter.operator === 'lte')),
      ),
      ...(value === undefined || value === null || value === ''
        ? []
        : [{ field, operator, value } as CrudFilter]),
    ]);
    setCurrent(1);
  };

  const setDateRange = (range: [Dayjs | null, Dayjs | null] | null): void => {
    setFilters((previous) => [
      ...previous.filter(
        (filter) =>
          !('field' in filter) ||
          filter.field !== 'createdAt' ||
          (filter.operator !== 'gte' && filter.operator !== 'lte'),
      ),
      ...(range?.[0] ? [{ field: 'createdAt', operator: 'gte', value: range[0].toISOString() } as CrudFilter] : []),
      ...(range?.[1] ? [{ field: 'createdAt', operator: 'lte', value: range[1].toISOString() } as CrudFilter] : []),
    ]);
    setCurrent(1);
  };

  const dateRange = useMemo(() => {
    const from = filters.find(
      (filter) => 'field' in filter && filter.field === 'createdAt' && filter.operator === 'gte',
    );
    const to = filters.find(
      (filter) => 'field' in filter && filter.field === 'createdAt' && filter.operator === 'lte',
    );
    const toDayjs = (value: unknown) => {
      if (!value) return null;
      const parsed = new Date(String(value));
      return Number.isNaN(parsed.getTime()) ? null : dayjs(parsed);
    };
    return [toDayjs(from && 'value' in from ? from.value : null), toDayjs(to && 'value' in to ? to.value : null)] as [
      Dayjs | null,
      Dayjs | null,
    ];
  }, [filters]);

  const categoryName = (id?: string | null): string =>
    categories.find((category) => category.id === id)?.name ?? id ?? '—';

  return (
    <div className="submissions-page">
      <Typography.Title level={3}>Submissions</Typography.Title>
      <Space wrap className="filters">
        <Input.Search
          aria-label="Search submissions"
          placeholder="Product or comments"
          allowClear
          defaultValue={String(filterValue(filters, 'q') ?? '')}
          onSearch={(value) => setFilter('q', value, 'contains')}
          style={{ width: 220 }}
        />
        <Select
          aria-label="Type"
          allowClear
          placeholder="Type"
          value={(filterValue(filters, 'type') as string) ?? undefined}
          options={toOptions(options.type)}
          onChange={(value) => setFilter('type', value)}
          style={{ width: 170 }}
        />
        <Select
          aria-label="Status"
          allowClear
          placeholder="Status"
          value={(filterValue(filters, 'status') as string) ?? undefined}
          options={toOptions(options.status)}
          onChange={(value) => setFilter('status', value)}
          style={{ width: 150 }}
        />
        <Select
          aria-label="Priority"
          allowClear
          placeholder="Priority"
          value={(filterValue(filters, 'priority') as string) ?? undefined}
          options={toOptions(options.priority)}
          onChange={(value) => setFilter('priority', value)}
          style={{ width: 130 }}
        />
        <Select
          aria-label="Category"
          allowClear
          placeholder="Category"
          value={(filterValue(filters, 'category') as string) ?? undefined}
          options={categories.map((category) => ({ value: category.id, label: category.name }))}
          onChange={(value) => setFilter('category', value)}
          style={{ width: 170 }}
        />
        <DatePicker.RangePicker value={dateRange} onChange={setDateRange} />
        <Select
          aria-label="Images"
          allowClear
          placeholder="Images"
          value={filterValue(filters, 'hasImages') as boolean | undefined}
          options={[
            { value: true, label: 'Has images' },
            { value: false, label: 'No images' },
          ]}
          onChange={(value) => setFilter('hasImages', value)}
          style={{ width: 140 }}
        />
        <Select
          aria-label="Spam"
          allowClear
          placeholder="Spam"
          value={filterValue(filters, 'isSpam') as boolean | undefined}
          options={[
            { value: false, label: 'Not spam' },
            { value: true, label: 'Spam' },
          ]}
          onChange={(value) => setFilter('isSpam', value)}
          style={{ width: 140 }}
        />
      </Space>

      <Table
        {...tableProps}
        rowKey="id"
        scroll={{ x: 900 }}
        loading={tableQueryResult.isLoading}
        locale={{ emptyText: <Empty description="No submissions match these filters" /> }}
        pagination={{
          current,
          pageSize,
          total:
            typeof tableProps.pagination === 'object' ? tableProps.pagination.total : undefined,
          onChange: (page, size) => {
            setCurrent(page);
            setPageSize(size);
          },
        }}
        onRow={(record) => ({
          onClick: () => setSelectedId(String(record.id ?? record.documentId)),
        })}
      >
        <Table.Column dataIndex="reference" title="Reference" sorter />
        <Table.Column dataIndex="productName" title="Product" />
        <Table.Column
          dataIndex="type"
          title="Type"
          sorter
          render={(value: string) => labelFor(toOptions(options.type), value)}
        />
        <Table.Column
          dataIndex="status"
          title="Status"
          sorter
          render={(value: string) => labelFor(toOptions(options.status), value)}
        />
        <Table.Column
          dataIndex="priority"
          title="Priority"
          sorter
          render={(value: string) => labelFor(toOptions(options.priority), value)}
        />
        <Table.Column
          dataIndex="category"
          title="Category"
          render={(value: string) => categoryName(value)}
        />
        <Table.Column
          dataIndex="createdAt"
          title="Created"
          sorter
          defaultSortOrder="descend"
          width={150}
          render={(value?: string) => formatDateTime(value)}
        />
      </Table>
      <SubmissionDrawer
        id={selectedId}
        onClose={() => setSelectedId(undefined)}
        onDeleted={() => void tableQueryResult.refetch()}
      />
    </div>
  );
}
