import { useEffect, useState } from 'react';
import { useTable } from '@refinedev/antd';
import {
  Button,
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
  const [form] = Form.useForm<GroupForm>();
  const [mergeForm] = Form.useForm<MergeForm>();

  useEffect(() => {
    if (tableQueryResult.isError) message.error('Demand groups could not be loaded.');
  }, [tableQueryResult.isError]);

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
    } catch (error) {
      message.error(failedMessage(error));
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
      <Table
        {...tableProps}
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
            <Button size="small" onClick={() => openForm(record)}>
              Edit
            </Button>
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
    </div>
  );
}
