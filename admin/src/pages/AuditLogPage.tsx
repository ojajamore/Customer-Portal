import { useCallback, useEffect, useState } from 'react';
import { Button, Empty, Input, Select, Space, Table, Tag, Typography, message } from 'antd';
import { formatDateTime } from '../lib/datetime';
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

type Severity = 'high' | 'medium' | 'low';

const ACTION_LABELS: Record<string, string> = {
  'category.create': 'Create',
  'category.delete': 'Delete',
  'category.update': 'Update',
  'demandGroup.merge': 'Merge',
  'demandGroup.split': 'Split',
  'image.remove': 'Remove',
  'matchSuggestion.confirm': 'Confirm',
  'matchSuggestion.createGroup': 'Create group',
  'matchSuggestion.reject': 'Reject',
  'report.export': 'Export',
  'submission.delete': 'Delete',
  'submission.priority': 'Priority change',
  'submission.spam': 'Spam flag',
  'submission.status': 'Status change',
};

const humanize = (value: string): string =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

const actionLabel = (action: string): string => {
  const known = ACTION_LABELS[action];
  if (known) return known;
  return humanize(action.split('.').pop() ?? action);
};

const severityFor = (action: string): { key: Severity; label: string; color: string } => {
  const verb = action.split('.').pop() ?? action;
  if (/(delete|remove|purge|merge|split)/i.test(verb)) {
    return { key: 'high', label: 'High', color: 'red' };
  }
  if (/(update|status|priority|spam|reject)/i.test(verb)) {
    return { key: 'medium', label: 'Medium', color: 'gold' };
  }
  return { key: 'low', label: 'Low', color: 'blue' };
};

const summaryText = (entry: AuditEntry): string => {
  const raw = entry.summary?.trim() ?? '';
  if (!raw) return '—';
  const actorSuffix = entry.actorLabel ? `(${entry.actorLabel})` : '';
  const withoutActor =
    actorSuffix && raw.endsWith(actorSuffix)
      ? raw.slice(0, -actorSuffix.length).trim()
      : raw;
  if (!withoutActor) return '—';
  return withoutActor.charAt(0).toUpperCase() + withoutActor.slice(1);
};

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
      <Space wrap className="audit-legend" size="small">
        <Typography.Text type="secondary">Severity</Typography.Text>
        <Tag color="red">High</Tag>
        <Tag color="gold">Medium</Tag>
        <Tag color="blue">Low</Tag>
      </Space>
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
          options={actions.map((value) => ({ value, label: actionLabel(value) }))}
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
        scroll={{ x: 820 }}
        rowClassName={(record) => `audit-row audit-row--${severityFor(record.action).key}`}
        locale={{ emptyText: <Empty description="No audit entries found" /> }}
      >
        <Table.Column
          dataIndex="createdAt"
          title="Date/time"
          width={170}
          render={(value: string) => formatDateTime(value)}
        />
        <Table.Column
          dataIndex="action"
          title="Action"
          width={160}
          render={(value: string) => {
            const severity = severityFor(value);
            return (
              <Tag
                color={severity.color}
                title={`${severity.label} severity`}
                aria-label={`${actionLabel(value)} (${severity.label} severity)`}
              >
                {actionLabel(value)}
              </Tag>
            );
          }}
        />
        <Table.Column
          dataIndex="actorLabel"
          title="Actioned by"
          width={220}
          render={(value?: string) => value ?? 'System'}
        />
        <Table.Column
          dataIndex="summary"
          title="Summary"
          render={(_: unknown, record: AuditEntry) => summaryText(record)}
        />
      </Table>
    </div>
  );
}
