import { useState } from 'react';
import { Button, Space, Typography, message } from 'antd';
import { downloadFile, HttpError } from '../lib/http';

const filename = (from: string, to: string): string =>
  `submissions-${from || 'all'}-to-${to || 'all'}.csv`;

export default function ReportsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [loading, setLoading] = useState(false);

  const download = async (): Promise<void> => {
    setLoading(true);
    try {
      const result = await downloadFile('/api/manage/reports/export', {
        params: { dateFrom: from || undefined, dateTo: to || undefined },
      });
      const href = URL.createObjectURL(result.blob);
      const link = document.createElement('a');
      link.href = href;
      link.download = result.filename ?? filename(from, to);
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
      message.success('Report download started');
    } catch (error) {
      message.error(
        error instanceof HttpError || error instanceof Error ? error.message : 'Download failed',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="reports-page">
      <Typography.Title level={3}>Reports</Typography.Title>
      <Typography.Paragraph type="secondary" className="muted">
        Export submissions as CSV for the selected date range.
      </Typography.Paragraph>
      <Space wrap className="filters">
        <label className="date-filter" htmlFor="report-from">
          <span>From</span>
          <input
            id="report-from"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => setFrom(event.target.value)}
          />
        </label>
        <label className="date-filter" htmlFor="report-to">
          <span>To</span>
          <input
            id="report-to"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => setTo(event.target.value)}
          />
        </label>
        <Button type="primary" onClick={() => void download()} loading={loading}>
          Download CSV
        </Button>
      </Space>
    </div>
  );
}
