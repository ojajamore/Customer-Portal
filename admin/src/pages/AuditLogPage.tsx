import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, Select, Space, Table, Typography, message } from 'antd';
import { apiRequest, HttpError } from '../lib/http';

type AuditEntry = {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  summary?: string | null;
  createdAt: string;
  actorLabel?: string | null;
};

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

export default function AuditLogPage() {
  const [data, setData] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [actor, setActor] = useState('');
  const [action, setAction] = useState<string>();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ data: AuditEntry[] }>('/api/manage/audit-log', {
        params: {
          actor: actor || undefined,
          action,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
        },
      });
      setData(result.data ?? []);
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setLoading(false);
    }
  }, [action, actor, dateFrom, dateTo]);

  useEffect(() => {
    void load();
  }, [load]);

  const actions = Array.from(new Set(data.map((entry) => entry.action))).sort();
  if (action && !actions.includes(action)) actions.unshift(action);

  return (
    <div className="audit-log-page">
      <Typography.Title level={3}>Audit log</Typography.Title>
      <Space wrap className="filters">
        <Input
          aria-label="Actor"
          placeholder="Actor"
          allowClear
          value={actor}
          onChange={(event) => setActor(event.target.value)}
          style={{ width: 220 }}
        />
        <Select
          aria-label="Action"
          allowClear
          placeholder="Action"
          value={action}
          options={actions.map((value) => ({ value, label: value }))}
          onChange={setAction}
          style={{ width: 220 }}
        />
        <label className="date-filter" htmlFor="audit-from">
          <span>From</span>
          <input
            id="audit-from"
            type="date"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(event) => setDateFrom(event.target.value)}
          />
        </label>
        <label className="date-filter" htmlFor="audit-to">
          <span>To</span>
          <input
            id="audit-to"
            type="date"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(event) => setDateTo(event.target.value)}
          />
        </label>
        <Button onClick={() => void load()}>Refresh</Button>
      </Space>
      <Table<AuditEntry>
        rowKey="id"
        dataSource={data}
        loading={loading}
        scroll={{ x: 900 }}
        locale={{ emptyText: <Empty description="No audit entries found" /> }}
      >
        <Table.Column
          dataIndex="createdAt"
          title="Date"
          render={(value: string) => new Date(value).toLocaleString()}
        />
        <Table.Column dataIndex="actorLabel" title="Actor" render={(value?: string) => value ?? '—'} />
        <Table.Column dataIndex="action" title="Action" />
        <Table.Column dataIndex="entityType" title="Entity type" />
        <Table.Column dataIndex="entityId" title="Entity" />
        <Table.Column dataIndex="summary" title="Summary" />
      </Table>
    </div>
  );
}
