import { useEffect, useState } from 'react';
import {
  Button,
  Empty,
  Form,
  Input,
  message,
  Modal,
  Popconfirm,
  Progress,
  Select,
  Space,
  Table,
  Tag,
  Typography,
} from 'antd';
import { apiRequest, HttpError } from '../lib/http';

type MatchEntity = {
  documentId?: string | null;
  reference?: string | null;
  productName?: string | null;
  brand?: string | null;
  normalizedName?: string | null;
  canonicalName?: string | null;
  status?: string | null;
};

type ComparedText = {
  submission?: string | null;
  demandGroup?: string | null;
  submissionNormalized?: string | null;
  demandGroupNormalized?: string | null;
};

type Suggestion = {
  id: string;
  documentId: string;
  status: string;
  score: number;
  submission: MatchEntity;
  demandGroup: MatchEntity;
  comparedText?: ComparedText;
  reviewedBy?: string | null;
  reviewedAt?: string | null;
  createdAt?: string | null;
};

type SuggestionList = {
  data: Suggestion[];
  meta: { page: number; pageSize: number; total: number };
};

type GroupForm = { canonicalName: string; brand?: string };

type Action = 'confirm' | 'reject' | 'create-group';

const PAGE_SIZE = 25;
const STATUSES = ['suggested', 'confirmed', 'rejected'];

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

const scorePercent = (score: number): number =>
  Math.round(Math.max(0, Math.min(1, Number(score) || 0)) * 100);

const formatDate = (value?: string | null): string => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

function MatchCard({
  eyebrow,
  title,
  brand,
  normalized,
}: {
  eyebrow: string;
  title?: string | null;
  brand?: string | null;
  normalized?: string | null;
}) {
  return (
    <div className="match-card">
      <span className="match-card-eyebrow">{eyebrow}</span>
      <strong>{title || '—'}</strong>
      <span className="muted">
        {[brand, normalized ? `normalized: ${normalized}` : null].filter(Boolean).join(' · ') || 'No brand or normalized text'}
      </span>
    </div>
  );
}

export default function MatchSuggestionsPage() {
  const [status, setStatus] = useState('suggested');
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [rows, setRows] = useState<Suggestion[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Suggestion | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form] = Form.useForm<GroupForm>();

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiRequest<SuggestionList>('/api/manage/match-suggestions', {
      params: { status, page, pageSize: PAGE_SIZE },
    })
      .then((result) => {
        if (!active) return;
        setRows(result.data ?? []);
        setTotal(result.meta?.total ?? 0);
      })
      .catch((error: unknown) => {
        if (active) message.error(failedMessage(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [status, page, reloadKey]);

  const act = async (
    record: Suggestion,
    action: Action,
    payload?: Record<string, unknown>,
  ): Promise<void> => {
    const id = record.documentId ?? record.id;
    setBusyId(id);
    try {
      await apiRequest(`/api/manage/match-suggestions/${id}/${action}`, {
        method: 'POST',
        payload,
      });
      message.success(
        action === 'confirm'
          ? 'Match confirmed'
          : action === 'reject'
            ? 'Suggestion rejected'
            : 'New demand group created',
      );
      setFormOpen(false);
      setSelected(null);
      form.resetFields();
      setPage(1);
      setReloadKey((value) => value + 1);
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  const openCreateGroup = (record: Suggestion): void => {
    setSelected(record);
    form.setFieldsValue({
      canonicalName: record.submission?.productName ?? record.submission?.normalizedName ?? '',
      brand: record.submission?.brand ?? undefined,
    });
    setFormOpen(true);
  };

  const createGroup = async (values: GroupForm): Promise<void> => {
    if (!selected) return;
    await act(selected, 'create-group', {
      canonicalName: values.canonicalName.trim(),
      brand: values.brand?.trim() || undefined,
    });
  };

  return (
    <div className="match-review-page">
      <Typography.Title level={3}>Match suggestions</Typography.Title>
      <Space wrap className="filters">
        <Select
          aria-label="Suggestion status"
          value={status}
          options={STATUSES.map((value) => ({ value, label: value }))}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          style={{ width: 170 }}
        />
      </Space>
      <Table<Suggestion>
        className="match-review-table"
        rowKey="documentId"
        dataSource={rows}
        loading={loading}
        scroll={{ x: 1040 }}
        pagination={{
          current: page,
          pageSize: PAGE_SIZE,
          total,
          showSizeChanger: false,
          onChange: setPage,
        }}
        locale={{ emptyText: <Empty description="No suggestions in this queue" /> }}
      >
        <Table.Column
          title="Submission"
          width={290}
          render={(_: unknown, record: Suggestion) => (
            <MatchCard
              eyebrow={record.submission?.reference ?? 'Submission'}
              title={record.submission?.productName ?? record.comparedText?.submission}
              brand={record.submission?.brand}
              normalized={
                record.submission?.normalizedName ?? record.comparedText?.submissionNormalized
              }
            />
          )}
        />
        <Table.Column
          title="Score"
          width={150}
          render={(_: unknown, record: Suggestion) => {
            const percent = scorePercent(record.score);
            return (
              <div className="match-score" aria-label={`Match score ${percent} percent`}>
                <Progress percent={percent} showInfo={false} size="small" />
                <strong>{percent}%</strong>
              </div>
            );
          }}
        />
        <Table.Column
          title="Demand group"
          width={290}
          render={(_: unknown, record: Suggestion) => (
            <MatchCard
              eyebrow={record.demandGroup?.documentId ?? 'Group'}
              title={record.demandGroup?.canonicalName ?? record.comparedText?.demandGroup}
              brand={record.demandGroup?.brand}
              normalized={
                record.demandGroup?.normalizedName ?? record.comparedText?.demandGroupNormalized
              }
            />
          )}
        />
        <Table.Column
          title="Review"
          width={180}
          render={(_: unknown, record: Suggestion) => (
            <div className="match-review-meta">
              <Tag>{record.status}</Tag>
              <span className="muted">{record.reviewedBy ?? 'Unreviewed'}</span>
              <span className="muted">{formatDate(record.reviewedAt ?? record.createdAt)}</span>
            </div>
          )}
        />
        <Table.Column
          title="Actions"
          width={260}
          render={(_: unknown, record: Suggestion) => {
            if (record.status !== 'suggested') return <span className="muted">Reviewed</span>;
            const id = record.documentId ?? record.id;
            return (
              <Space wrap>
                <Popconfirm
                  title="Confirm this match?"
                  onConfirm={() => void act(record, 'confirm')}
                >
                  <Button type="primary" size="small" disabled={busyId === id}>
                    Confirm
                  </Button>
                </Popconfirm>
                <Popconfirm
                  title="Reject this suggestion?"
                  onConfirm={() => void act(record, 'reject')}
                >
                  <Button danger size="small" disabled={busyId === id}>
                    Reject
                  </Button>
                </Popconfirm>
                <Button size="small" disabled={busyId === id} onClick={() => openCreateGroup(record)}>
                  Create new
                </Button>
              </Space>
            );
          }}
        />
      </Table>

      <Modal
        open={formOpen}
        title="Create a new demand group"
        onCancel={() => setFormOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={Boolean(selected && busyId === (selected.documentId ?? selected.id))}
      >
        <Form form={form} layout="vertical" onFinish={(values) => void createGroup(values)}>
          <Form.Item
            label="Canonical name"
            name="canonicalName"
            rules={[{ required: true, message: 'Enter a group name' }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="Brand" name="brand">
            <Input maxLength={80} />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
