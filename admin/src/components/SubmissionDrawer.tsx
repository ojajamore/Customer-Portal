import { useEffect, useMemo, useState } from 'react';
import { useOne } from '@refinedev/core';
import contract from '@contract/submission-rules.json';
import {
  Button,
  Descriptions,
  Divider,
  Drawer,
  Empty,
  Input,
  message,
  Modal,
  Popconfirm,
  Select,
  Skeleton,
  Space,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import ImageViewer, { type SubmissionImage } from './ImageViewer';
import { formatDateTime } from '../lib/datetime';
import { apiRequest, HttpError } from '../lib/http';
import {
  labelFor,
  toOptions,
  useCategories,
  useManageOptions,
  type Category,
} from '../lib/options';

type Detail = {
  id: string;
  reference?: string;
  type?: string;
  formType?: string | null;
  submittedAt?: string | null;
  storeLocation?: string | null;
  fieldValues?: Record<string, unknown> | null;
  status?: string;
  priority?: string;
  productName?: string | null;
  brand?: string | null;
  categoryName?: string | null;
  description?: string | null;
  comments?: string | null;
  feedbackCategory?: string | null;
  purchaseFrequency?: string | null;
  rating?: number | null;
  isSpam?: boolean;
  source?: string;
  createdAt?: string;
  images?: SubmissionImage[];
  history?: { fromStatus?: string | null; toStatus?: string; reason?: string | null; actor?: string; createdAt?: string }[];
  notes?: { id?: string; body?: string; author?: string; createdAt?: string }[];
};

const failedMessage = (error: unknown): string =>
  error instanceof HttpError || error instanceof Error ? error.message : 'Request failed';

const SOURCE_LABELS: Record<string, string> = {
  aisle: 'In-store QR',
  aisle1: 'In-store QR',
  aisle2: 'In-store QR',
  aisle3: 'In-store QR',
  checkout: 'Checkout',
  direct: 'Direct',
  leaflet: 'Leaflet',
  online: 'Online',
  poster: 'In-store poster',
  receipt: 'Receipt',
  shelf: 'Shelf',
};

const sourceLabel = (value?: string | null): string =>
  value ? SOURCE_LABELS[value] ?? value : '—';

type ContractField = {
  name: string;
  label: string;
  options?: { value: string; label: string }[];
};

const forms = contract.forms as unknown as {
  shared: Record<string, { fields: ContractField[] }>;
  types: Record<
    string,
    { sections: { fields?: ContractField[]; shared?: string }[] }
  >;
};

const answerFields = new Map<string, ContractField>();
const addFields = (fields: ContractField[] = []): void => {
  for (const field of fields) {
    if (!answerFields.has(field.name)) answerFields.set(field.name, field);
  }
};
for (const section of Object.values(forms.shared)) addFields(section.fields);
for (const definition of Object.values(forms.types)) {
  for (const section of definition.sections) {
    addFields(section.fields);
    if (section.shared) addFields(forms.shared[section.shared]?.fields);
  }
}

const humanize = (value: string): string =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());

const isCategoryId = (value: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

const displayScalar = (
  name: string,
  value: unknown,
  categories: Category[],
  categoryName?: string | null,
): string => {
  if (value === null || value === undefined || value === '') return '—';
  const text = String(value);
  if (isCategoryId(text)) {
    return categoryName || categories.find((category) => category.id === text)?.name || text;
  }
  const option = answerFields.get(name)?.options?.find((item) => item.value === text);
  if (option) return option.label;
  if (text === 'true') return 'Yes';
  if (text === 'false') return 'No';
  if (/^[a-z0-9]+([_-][a-z0-9]+)+$/.test(text) || /[a-z][A-Z]/.test(text)) {
    return humanize(text);
  }
  return text;
};

const formatAnswerValue = (
  name: string,
  value: unknown,
  categories: Category[],
  categoryName?: string | null,
): string => {
  if (value === null || value === undefined || value === '') return '—';
  if (Array.isArray(value)) {
    return value.map((item) => displayScalar(name, item, categories, categoryName)).join(', ');
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .map(
        ([key, item]) =>
          `${humanize(key)}: ${displayScalar(name, item, categories, categoryName)}`,
      )
      .join(', ');
  }
  return displayScalar(name, value, categories, categoryName);
};

export default function SubmissionDrawer({
  id,
  onClose,
  onDeleted,
}: {
  id?: string;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const options = useManageOptions();
  const categories = useCategories();
  const { data, isLoading, refetch } = useOne<Detail>({
    resource: 'submissions',
    id: id ?? '',
    queryOptions: { enabled: Boolean(id) },
  });
  const detail = data?.data;
  const [statusOpen, setStatusOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState<string>();
  const [statusReason, setStatusReason] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    setStatusOpen(false);
    setTargetStatus(undefined);
    setStatusReason('');
    setNoteBody('');
    setDeleting(false);
  }, [id]);

  const images = useMemo(() => detail?.images ?? [], [detail?.images]);

  const run = async (
    path: string,
    method: 'PATCH' | 'POST',
    payload: Record<string, unknown>,
    success: string,
  ): Promise<void> => {
    try {
      await apiRequest(path, { method, payload });
      message.success(success);
      await refetch();
    } catch (error) {
      message.error(failedMessage(error));
    }
  };

  const remove = async (): Promise<void> => {
    if (!detail) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/manage/submissions/${detail.id}`, { method: 'DELETE' });
      message.success('Submission deleted');
      onDeleted?.();
      onClose();
    } catch (error) {
      message.error(failedMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const statusOptions = toOptions(
    (options.statusTransitions[detail?.status ?? ''] ?? []).filter((status) =>
      options.status.includes(status),
    ),
  );

  return (
    <Drawer
      open={Boolean(id)}
      onClose={onClose}
      width={Math.min(720, typeof window === 'undefined' ? 720 : window.innerWidth - 24)}
      title={detail?.reference ?? 'Submission'}
      destroyOnClose
    >
      {isLoading && <Skeleton active paragraph={{ rows: 8 }} />}
      {!isLoading && !detail && <Empty description="Submission not found" />}
      {!isLoading && detail && (
        <>
          <Space wrap className="detail-actions">
            <Button
              type="primary"
              disabled={statusOptions.length === 0}
              onClick={() => {
                setTargetStatus(statusOptions[0]?.value);
                setStatusOpen(true);
              }}
            >
              Change status
            </Button>
            <Select
              aria-label="Priority"
              value={detail.priority}
              options={toOptions(options.priority)}
              style={{ width: 150 }}
              onChange={(priority) =>
                run(
                  `/api/manage/submissions/${detail.id}/priority`,
                  'PATCH',
                  { priority },
                  'Priority updated',
                )
              }
            />
            <Popconfirm
              title={detail.isSpam ? 'Mark as not spam?' : 'Mark as spam?'}
              description="This changes which lists include the submission."
              onConfirm={() =>
                run(
                  `/api/manage/submissions/${detail.id}/spam`,
                  'PATCH',
                  { isSpam: !detail.isSpam },
                  detail.isSpam ? 'Removed from spam' : 'Marked as spam',
                )
              }
            >
              <Button danger={!detail.isSpam}>{detail.isSpam ? 'Unmark spam' : 'Mark spam'}</Button>
            </Popconfirm>
            <Popconfirm
              title="Delete this submission?"
              description="This removes the submission, images, history, and notes."
              okText="Delete"
              okButtonProps={{ danger: true, loading: deleting }}
              onConfirm={remove}
            >
              <Button danger loading={deleting}>
                Delete submission
              </Button>
            </Popconfirm>
          </Space>

          <Descriptions bordered column={1} size="small" className="detail-fields">
            <Descriptions.Item label="Type">
              {labelFor(toOptions(options.type), detail.type)}
            </Descriptions.Item>
            <Descriptions.Item label="Form">{detail.formType ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Store location">
              {detail.storeLocation ?? '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Submitted">
              {formatDateTime(detail.submittedAt)}
            </Descriptions.Item>
            <Descriptions.Item label="Status">
              <Tag>{labelFor(toOptions(options.status), detail.status)}</Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Priority">
              {labelFor(toOptions(options.priority), detail.priority)}
            </Descriptions.Item>
            <Descriptions.Item label="Product">{detail.productName ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Brand">{detail.brand ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Category">{detail.categoryName ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Feedback">
              {detail.feedbackCategory ? toOptions([detail.feedbackCategory])[0].label : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Purchase frequency">
              {detail.purchaseFrequency ?? '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Rating">{detail.rating ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Description">{detail.description ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Comments">{detail.comments ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Source">{sourceLabel(detail.source)}</Descriptions.Item>
            <Descriptions.Item label="Created">
              {formatDateTime(detail.createdAt)}
            </Descriptions.Item>
          </Descriptions>

          <Typography.Title level={5}>All answers</Typography.Title>
          {detail.fieldValues && Object.keys(detail.fieldValues).length > 0 ? (
            <Descriptions bordered column={1} size="small" className="detail-fields">
              {Object.entries(detail.fieldValues).map(([name, value]) => (
                <Descriptions.Item
                  key={name}
                  label={answerFields.get(name)?.label ?? humanize(name)}
                >
                  {formatAnswerValue(name, value, categories, detail.categoryName)}
                </Descriptions.Item>
              ))}
            </Descriptions>
          ) : (
            <Empty description="No structured answers" />
          )}

          <Typography.Title level={5}>Images</Typography.Title>
          <ImageViewer images={images} />

          <Divider />
          <Typography.Title level={5}>Status history</Typography.Title>
          {detail.history?.length ? (
            <Timeline
              items={(detail.history ?? []).map((entry, index) => ({
                key: `${entry.createdAt ?? ''}-${index}`,
                children: (
                  <div>
                    <strong>{labelFor(toOptions(options.status), entry.toStatus)}</strong>
                    <div className="muted">
                      {entry.actor ?? 'Manager'}
                      {entry.createdAt ? ` · ${formatDateTime(entry.createdAt)}` : ''}
                    </div>
                    {entry.reason ? <div>{entry.reason}</div> : null}
                  </div>
                ),
              }))}
            />
          ) : (
            <Empty description="No status changes yet" />
          )}

          <Divider />
          <Typography.Title level={5}>Notes</Typography.Title>
          <Space direction="vertical" className="notes-composer" style={{ width: '100%' }}>
            <Input.TextArea
              aria-label="New note"
              rows={3}
              maxLength={2000}
              value={noteBody}
              onChange={(event) => setNoteBody(event.target.value)}
              placeholder="Add an internal note"
            />
            <Button
              type="primary"
              disabled={!noteBody.trim()}
              onClick={async () => {
                await run(
                  `/api/manage/submissions/${detail.id}/notes`,
                  'POST',
                  { body: noteBody.trim() },
                  'Note added',
                );
                setNoteBody('');
              }}
            >
              Add note
            </Button>
          </Space>
          {detail.notes?.length ? (
            <div className="notes-list">
              {detail.notes.map((note, index) => (
                <div className="note" key={note.id ?? index}>
                  <div className="muted">
                    {note.author ?? 'Manager'}
                    {note.createdAt ? ` · ${formatDateTime(note.createdAt)}` : ''}
                  </div>
                  <div>{note.body}</div>
                </div>
              ))}
            </div>
          ) : (
            <Empty description="No notes yet" />
          )}
        </>
      )}

      <Modal
        open={statusOpen}
        title="Change status"
        okText="Update status"
        okButtonProps={{ disabled: !targetStatus }}
        onCancel={() => setStatusOpen(false)}
        onOk={async () => {
          if (!targetStatus) return;
          await run(
            `/api/manage/submissions/${detail?.id}/status`,
            'PATCH',
            { toStatus: targetStatus, reason: statusReason },
            'Status updated',
          );
          setStatusOpen(false);
        }}
      >
        <Space direction="vertical" style={{ width: '100%' }}>
          <Select
            aria-label="New status"
            value={targetStatus}
            options={statusOptions}
            style={{ width: '100%' }}
            onChange={setTargetStatus}
          />
          <Input.TextArea
            aria-label="Reason"
            rows={3}
            maxLength={500}
            value={statusReason}
            onChange={(event) => setStatusReason(event.target.value)}
            placeholder="Reason (optional)"
          />
        </Space>
      </Modal>
    </Drawer>
  );
}
