import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Empty, Switch, Table, Typography, message } from 'antd';
import { apiRequest, HttpError } from '../lib/http';

type CategorySetting = {
  id: string;
  name: string;
  slug: string;
  active: boolean;
  sortOrder: number;
};

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

export default function CategorySettingsPage() {
  const [data, setData] = useState<CategorySetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string>();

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
        current
          .map((item) => (item.id === record.id ? { ...item, ...updated } : item))
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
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
        items
          .map((item) => {
            if (item.id === current.id) return { ...item, ...current };
            if (item.id === other.id) return { ...item, ...other };
            return item;
          })
          .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
      );
      message.success('Category order updated');
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setSavingId(undefined);
    }
  };

  return (
    <div className="category-settings-page">
      <Typography.Title level={3}>Category settings</Typography.Title>
      <Typography.Paragraph type="secondary" className="muted">
        Disable or reorder categories. Categories cannot be deleted here.
      </Typography.Paragraph>
      <Card>
        <Table<CategorySetting>
          rowKey="id"
          dataSource={data}
          loading={loading}
          pagination={false}
          scroll={{ x: 640 }}
          locale={{ emptyText: <Empty description="No categories found" /> }}
        >
          <Table.Column dataIndex="name" title="Name" />
          <Table.Column dataIndex="slug" title="Slug" />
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
        </Table>
      </Card>
    </div>
  );
}
