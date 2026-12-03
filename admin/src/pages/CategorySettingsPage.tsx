import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Input, Modal, Popconfirm, Space, Switch, Table, Typography, message } from 'antd';
import { apiRequest, HttpError } from '../lib/http';

type CategorySetting = {
  id: string;
  name: string;
  active: boolean;
  sortOrder: number;
};

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

const sortCategories = (items: CategorySetting[]): CategorySetting[] =>
  [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

export default function CategorySettingsPage() {
  const [data, setData] = useState<CategorySetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string>();
  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [adding, setAdding] = useState(false);
  const [deletingId, setDeletingId] = useState<string>();

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiRequest<{ data: CategorySetting[] }>('/api/manage/category-settings');
      setData(result.data ?? []);
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (record: CategorySetting, patch: Partial<CategorySetting>): Promise<void> => {
    setSavingId(record.id);
    try {
      const updated = await apiRequest<CategorySetting>(`/api/manage/category-settings/${record.id}`, {
        method: 'PATCH',
        payload: patch,
      });
      setData((current) =>
        sortCategories(current.map((item) => (item.id === record.id ? { ...item, ...updated } : item))),
      );
      message.success('Category updated');
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setSavingId(undefined);
    }
  };

  const move = async (record: CategorySetting, direction: -1 | 1): Promise<void> => {
    const index = data.findIndex((item) => item.id === record.id);
    const target = data[index + direction];
    if (!target) return;
    setSavingId(record.id);
    try {
      const [current, other] = await Promise.all([
        apiRequest<CategorySetting>(`/api/manage/category-settings/${record.id}`, {
          method: 'PATCH',
          payload: { sortOrder: target.sortOrder },
        }),
        apiRequest<CategorySetting>(`/api/manage/category-settings/${target.id}`, {
          method: 'PATCH',
          payload: { sortOrder: record.sortOrder },
        }),
      ]);
      setData((items) =>
        sortCategories(
          items.map((item) => {
            if (item.id === current.id) return { ...item, ...current };
            if (item.id === other.id) return { ...item, ...other };
            return item;
          }),
        ),
      );
      message.success('Category order updated');
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setSavingId(undefined);
    }
  };

  const addCategory = async (): Promise<void> => {
    const name = newName.trim();
    if (!name) {
      message.error('Enter a category name');
      return;
    }
    setAdding(true);
    try {
      const created = await apiRequest<CategorySetting>('/api/manage/categories', {
        method: 'POST',
        payload: { name },
      });
      setData((current) => sortCategories([...current, created]));
      setAddOpen(false);
      setNewName('');
      message.success('Category added');
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setAdding(false);
    }
  };

  const removeCategory = async (record: CategorySetting): Promise<void> => {
    setDeletingId(record.id);
    try {
      await apiRequest(`/api/manage/category-settings/${record.id}`, { method: 'DELETE' });
      setData((current) => current.filter((item) => item.id !== record.id));
      message.success('Category deleted');
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setDeletingId(undefined);
    }
  };

  return (
    <div className="category-settings-page">
      <Typography.Title level={3}>Category settings</Typography.Title>
      <Typography.Paragraph type="secondary" className="muted">
        Add, disable, reorder or delete categories. Changes appear on the customer site on its
        next load.
      </Typography.Paragraph>
      <div className="category-toolbar">
        <Button type="primary" onClick={() => setAddOpen(true)}>
          Add category
        </Button>
      </div>
      <Card>
        <Table<CategorySetting>
          rowKey="id"
          dataSource={data}
          loading={loading}
          pagination={false}
          scroll={{ x: 520 }}
          locale={{ emptyText: <Empty description="No categories found" /> }}
        >
          <Table.Column dataIndex="name" title="Name" />
          <Table.Column dataIndex="sortOrder" title="Sort order" width={120} />
          <Table.Column
            dataIndex="active"
            title="Active"
            width={120}
            render={(value: boolean, record: CategorySetting) => (
              <Switch
                aria-label={`Active ${record.name}`}
                checked={value}
                loading={savingId === record.id}
                onChange={(checked) => void save(record, { active: checked })}
              />
            )}
          />
          <Table.Column
            title="Order"
            width={180}
            render={(_: unknown, record: CategorySetting, index: number) => (
              <div className="category-order-actions">
                <Button
                  size="small"
                  disabled={index === 0 || savingId === record.id}
                  onClick={() => void move(record, -1)}
                >
                  Up
                </Button>
                <Button
                  size="small"
                  disabled={index === data.length - 1 || savingId === record.id}
                  onClick={() => void move(record, 1)}
                >
                  Down
                </Button>
              </div>
            )}
          />
          <Table.Column
            title="Delete"
            width={100}
            render={(_: unknown, record: CategorySetting) => (
              <Popconfirm
                title="Delete this category?"
                description="Categories used by submissions or demand groups cannot be deleted; disable them instead."
                okText="Delete"
                cancelText="Cancel"
                okButtonProps={{ danger: true }}
                onConfirm={() => void removeCategory(record)}
              >
                <Button danger size="small" loading={deletingId === record.id}>
                  Delete
                </Button>
              </Popconfirm>
            )}
          />
        </Table>
      </Card>
      <Modal
        title="Add category"
        open={addOpen}
        okText="Add"
        confirmLoading={adding}
        onOk={() => void addCategory()}
        onCancel={() => {
          setAddOpen(false);
          setNewName('');
        }}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <label htmlFor="new-category-name">Category name</label>
          <Input
            id="new-category-name"
            aria-label="Category name"
            value={newName}
            maxLength={100}
            onChange={(event) => setNewName(event.target.value)}
            onPressEnter={() => void addCategory()}
          />
        </Space>
      </Modal>
    </div>
  );
}
