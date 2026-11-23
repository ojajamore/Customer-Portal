import { useEffect, useMemo, useState } from 'react';
import { useOne } from '@refinedev/core';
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
import { apiRequest, HttpError } from '../lib/http';
import { labelFor, toOptions, useManageOptions } from '../lib/options';

type Detail = {
  id: string;
  reference?: string;
  type?: string;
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

export default function SubmissionDrawer({
  id,
  onClose,
}: {
  id?: string;
  onClose: () => void;
}) {
  const options = useManageOptions();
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

  useEffect(() => {
    setStatusOpen(false);
    setTargetStatus(undefined);
    setStatusReason('');
    setNoteBody('');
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
          </Space>

          <Descriptions bordered column={1} size="small" className="detail-fields">
            <Descriptions.Item label="Type">
              {labelFor(toOptions(options.type), detail.type)}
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
            <Descriptions.Item label="Source">{detail.source ?? '—'}</Descriptions.Item>
            <Descriptions.Item label="Created">
              {detail.createdAt ? new Date(detail.createdAt).toLocaleString() : '—'}
            </Descriptions.Item>
          </Descriptions>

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
                      {entry.createdAt ? ` · ${new Date(entry.createdAt).toLocaleString()}` : ''}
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
                    {note.createdAt ? ` · ${new Date(note.createdAt).toLocaleString()}` : ''}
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
