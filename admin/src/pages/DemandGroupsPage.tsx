import { useCallback, useEffect, useState } from 'react';
import { useTable } from '@refinedev/antd';
import {
  Button,
  Card,
  Empty,
  Form,
  Input,
  message,
  Modal,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import WeeklyTrend from '../components/WeeklyTrend';
import { apiRequest, HttpError } from '../lib/http';
import { useCategories } from '../lib/options';

type Group = {
  id: string;
  canonicalName?: string;
  normalizedName?: string;
  brand?: string | null;
  category?: string | null;
  notes?: string | null;
  submissionCount?: number;
};

type GroupForm = {
  canonicalName: string;
  brand?: string;
  category?: string;
  notes?: string;
};

type MergeForm = { targetId: string; sourceIds: string[] };

type GroupSubmission = {
  documentId: string;
  reference?: string | null;
  productName?: string | null;
  brand?: string | null;
};

type SplitForm = { canonicalName: string; brand?: string; submissionIds: string[] };

type TrendPoint = { week: string; count: number };

type RankedGroup = {
  documentId: string;
  canonicalName: string;
  normalizedName: string;
  brand?: string | null;
  status: string;
  submissionCount: number;
  weeklyTrend: TrendPoint[];
};

type ProductAnalytics = {
  data: RankedGroup[];
  meta: { weeks: number; from: string; to: string };
};

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

export default function DemandGroupsPage() {
  const categories = useCategories();
  const { tableProps, tableQueryResult } = useTable<Group>({
    resource: 'demand-groups',
    syncWithLocation: true,
    errorNotification: false,
  });
  const [editing, setEditing] = useState<Group | undefined>();
  const [formOpen, setFormOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [splitGroup, setSplitGroup] = useState<Group | undefined>();
  const [splitSubmissions, setSplitSubmissions] = useState<GroupSubmission[]>([]);
  const [splitLoading, setSplitLoading] = useState(false);
  const [form] = Form.useForm<GroupForm>();
  const [mergeForm] = Form.useForm<MergeForm>();
  const [splitForm] = Form.useForm<SplitForm>();
  const [ranking, setRanking] = useState<ProductAnalytics | null>(null);
  const [rankingLoading, setRankingLoading] = useState(true);

  useEffect(() => {
    if (tableQueryResult.isError) message.error('Demand groups could not be loaded.');
  }, [tableQueryResult.isError]);

  const loadRanking = useCallback(async () => {
    setRankingLoading(true);
    try {
      setRanking(await apiRequest<ProductAnalytics>('/api/manage/analytics/products'));
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setRankingLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRanking();
  }, [loadRanking]);

  const openForm = (group?: Group): void => {
    setEditing(group);
    form.setFieldsValue({
      canonicalName: group?.canonicalName ?? '',
      brand: group?.brand ?? undefined,
      category: group?.category ?? undefined,
      notes: group?.notes ?? undefined,
    });
    setFormOpen(true);
  };

  const save = async (values: GroupForm): Promise<void> => {
    try {
      if (editing) {
        await apiRequest(`/api/manage/demand-groups/${editing.id}`, {
          method: 'PATCH',
          payload: values,
        });
      } else {
        await apiRequest('/api/manage/demand-groups', { method: 'POST', payload: values });
      }
      message.success(editing ? 'Demand group updated' : 'Demand group created');
      setFormOpen(false);
      await tableQueryResult.refetch();
      await loadRanking();
    } catch (error) {
      message.error(failedMessage(error));
    }
  };

  const merge = async (values: MergeForm): Promise<void> => {
    try {
      await apiRequest(`/api/manage/demand-groups/${values.targetId}/merge`, {
        method: 'POST',
        payload: { targetId: values.targetId, sourceIds: values.sourceIds },
      });
      message.success('Demand groups merged');
      setMergeOpen(false);
      mergeForm.resetFields();
      await tableQueryResult.refetch();
      await loadRanking();
    } catch (error) {
      message.error(failedMessage(error));
    }
  };

  const openSplit = async (group: Group): Promise<void> => {
    setSplitGroup(group);
    splitForm.setFieldsValue({
      canonicalName: '',
      brand: group.brand ?? undefined,
      submissionIds: [],
    });
    setSplitSubmissions([]);
    setSplitOpen(true);
    setSplitLoading(true);
    try {
      const result = await apiRequest<{ data: GroupSubmission[] }>(
        `/api/manage/demand-groups/${group.id}/submissions`,
      );
      setSplitSubmissions(result.data ?? []);
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setSplitLoading(false);
    }
  };

  const split = async (values: SplitForm): Promise<void> => {
    if (!splitGroup) return;
    setSplitting(true);
    try {
      await apiRequest(`/api/manage/demand-groups/${splitGroup.id}/split`, {
        method: 'POST',
        payload: values,
      });
      message.success('Submissions split into a new group');
      setSplitOpen(false);
      setSplitGroup(undefined);
      splitForm.resetFields();
      await tableQueryResult.refetch();
      await loadRanking();
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setSplitting(false);
    }
  };

  return (
    <div className="demand-groups-page">
      <Space className="page-header">
        <h2>Demand groups</h2>
        <Button type="primary" onClick={() => openForm()}>
          New group
        </Button>
        <Button onClick={() => setMergeOpen(true)}>Merge groups</Button>
      </Space>
      <Card
        className="demand-ranking"
        title="Demand ranking"
        extra={
          ranking?.meta ? (
            <span className="muted">
              {ranking.meta.weeks} weeks · {ranking.meta.from} to {ranking.meta.to}
            </span>
          ) : null
        }
      >
        <Table<RankedGroup>
          className="demand-ranking-table"
          rowKey="documentId"
          dataSource={(ranking?.data ?? []).slice(0, 50)}
          loading={rankingLoading}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          size="small"
          scroll={{ x: 720 }}
          locale={{ emptyText: <Empty description="No ranked demand groups yet" /> }}
        >
          <Table.Column
            title="Rank"
            width={64}
            render={(_: unknown, __: RankedGroup, index: number) => (
              <span className="rank-cell">{index + 1}</span>
            )}
          />
          <Table.Column
            dataIndex="canonicalName"
            title="Product"
            render={(value: string, record: RankedGroup) => (
              <div className="ranked-product">
                <strong>{value}</strong>
                <span className="muted">
                  {record.brand ? `${record.brand} · ` : ''}
                  {record.normalizedName}
                </span>
              </div>
            )}
          />
          <Table.Column
            dataIndex="submissionCount"
            title="Submissions"
            width={110}
            render={(value: number) => <strong>{value}</strong>}
          />
          <Table.Column
            dataIndex="weeklyTrend"
            title="Weekly trend"
            width={240}
            render={(points: TrendPoint[], record: RankedGroup) => (
              <WeeklyTrend points={points ?? []} label={record.canonicalName} />
            )}
          />
          <Table.Column
            dataIndex="status"
            title="Status"
            width={100}
            render={(value: string) => <Tag>{value ?? 'active'}</Tag>}
          />
        </Table>
      </Card>
      <h3 className="demand-groups-heading">Manage groups</h3>
      <Table
        {...tableProps}
        className="manage-groups-table"
        rowKey="id"
        loading={tableQueryResult.isLoading}
        locale={{ emptyText: <Empty description="No demand groups yet" /> }}
      >
        <Table.Column dataIndex="canonicalName" title="Name" />
        <Table.Column dataIndex="normalizedName" title="Normalized" />
        <Table.Column dataIndex="brand" title="Brand" />
        <Table.Column
          dataIndex="category"
          title="Category"
          render={(value: string) => categories.find((category) => category.id === value)?.name ?? '—'}
        />
        <Table.Column dataIndex="submissionCount" title="Submissions" />
        <Table.Column
          dataIndex="status"
          title="Status"
          render={(value: string) => <Tag>{value ?? 'active'}</Tag>}
        />
        <Table.Column
          title="Actions"
          render={(_: unknown, record: Group) => (
            <Space wrap>
              <Button size="small" onClick={() => openForm(record)}>
                Edit
              </Button>
              <Button size="small" onClick={() => void openSplit(record)}>
                Split
              </Button>
            </Space>
          )}
        />
      </Table>

      <Modal
        open={formOpen}
        title={editing ? 'Edit demand group' : 'New demand group'}
        onCancel={() => setFormOpen(false)}
        onOk={() => form.submit()}
      >
        <Form form={form} layout="vertical" onFinish={save}>
          <Form.Item
            label="Canonical name"
            name="canonicalName"
            rules={[{ required: true, message: 'Enter a name' }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="Brand" name="brand">
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item label="Category" name="category">
            <Select
              allowClear
              options={categories.map((category) => ({ value: category.id, label: category.name }))}
            />
          </Form.Item>
          <Form.Item label="Notes" name="notes">
            <Input.TextArea rows={3} maxLength={2000} />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={mergeOpen}
        title="Merge demand groups"
        onCancel={() => setMergeOpen(false)}
        onOk={() => mergeForm.submit()}
      >
        <Form form={mergeForm} layout="vertical" onFinish={merge}>
          <Form.Item
            label="Keep group"
            name="targetId"
            rules={[{ required: true, message: 'Choose the group to keep' }]}
          >
            <Select
              options={(tableProps.dataSource ?? []).map((group) => ({
                value: String(group.id),
                label: group.canonicalName ?? String(group.id),
              }))}
            />
          </Form.Item>
          <Form.Item
            label="Merge into it"
            name="sourceIds"
            rules={[{ required: true, message: 'Choose at least one group' }]}
          >
            <Select
              mode="multiple"
              options={(tableProps.dataSource ?? []).map((group) => ({
                value: String(group.id),
                label: group.canonicalName ?? String(group.id),
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        open={splitOpen}
        title={`Split ${splitGroup?.canonicalName ?? 'group'}`}
        onCancel={() => setSplitOpen(false)}
        onOk={() => splitForm.submit()}
        confirmLoading={splitting}
      >
        <Form form={splitForm} layout="vertical" onFinish={split}>
          <Form.Item
            label="New group name"
            name="canonicalName"
            rules={[{ required: true, message: 'Enter a name' }]}
          >
            <Input maxLength={120} />
          </Form.Item>
          <Form.Item label="Brand" name="brand">
            <Input maxLength={80} />
          </Form.Item>
          <Form.Item
            label="Submissions to move"
            name="submissionIds"
            rules={[{ required: true, message: 'Choose at least one submission' }]}
          >
            <Select
              mode="multiple"
              loading={splitLoading}
              options={splitSubmissions.map((submission) => ({
                value: submission.documentId,
                label: `${submission.reference ?? submission.documentId} — ${submission.productName ?? 'Untitled'}`,
              }))}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
