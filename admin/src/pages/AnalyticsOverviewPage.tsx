import { useEffect, useState } from 'react';
import { Card, Col, Empty, Row, Statistic, Typography } from 'antd';
import { apiRequest } from '../lib/http';

type TrendPoint = { date: string; count: number };
type OverviewAnalytics = {
  counts: {
    type: Record<string, number>;
    status: Record<string, number>;
    priority: Record<string, number>;
  };
  trend: TrendPoint[];
  meta: { total: number; days: number; from: string; to: string };
};

const formatLabel = (value: string): string =>
  value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function CountBars({ counts }: { counts: Record<string, number> }) {
  const rows = Object.entries(counts).map(([key, count]) => ({
    key,
    label: formatLabel(key),
    count,
  }));
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (rows.length === 0) return <Empty description="No data" />;

  return (
    <div className="metric-bars">
      {rows.map((row) => (
        <div
          className="metric-bar-row"
          key={row.key}
          role="img"
          aria-label={`${row.label}: ${row.count} submissions`}
        >
          <span className="metric-bar-label">{row.label}</span>
          <div className="metric-bar-track">
            <div
              className="metric-bar-fill"
              style={{ width: `${Math.round((row.count / max) * 100)}%` }}
            />
          </div>
          <strong>{row.count}</strong>
        </div>
      ))}
    </div>
  );
}

function DailyTrend({ meta, points }: { meta: OverviewAnalytics['meta']; points: TrendPoint[] }) {
  if (points.length === 0) return <Empty description="No trend data" />;
  const max = Math.max(1, ...points.map((point) => point.count));
  const total = points.reduce((sum, point) => sum + point.count, 0);
  const latest = points[points.length - 1];
  const busiest = points.reduce((top, point) => (point.count > top.count ? point : top), points[0]);

  return (
    <div className="daily-trend">
      <div className="daily-trend-summary">
        <span>{total} submissions in window</span>
        <span>Latest day {latest.count}</span>
        <span>
          Busiest {busiest.date} · {busiest.count}
        </span>
      </div>
      <div
        className="daily-trend-chart"
        role="group"
        aria-label={`Daily submissions from ${meta.from} to ${meta.to}`}
      >
        {points.map((point) => (
          <div
            className="daily-trend-bar"
            key={point.date}
            role="img"
            aria-label={`${point.date}: ${point.count} submissions`}
            title={`${point.date}: ${point.count}`}
          >
            <div
              className="daily-trend-bar-fill"
              style={{ height: `${Math.round((point.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="daily-trend-axis">
        <span>{meta.from}</span>
        <span>{meta.to}</span>
      </div>
    </div>
  );
}

export default function AnalyticsOverviewPage() {
  const [data, setData] = useState<OverviewAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<OverviewAnalytics>('/api/manage/analytics/overview')
      .then((result) => {
        if (active) setData(result);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const typeCounts = data?.counts?.type ?? {};
  const statusCounts = data?.counts?.status ?? {};
  const priorityCounts = data?.counts?.priority ?? {};
  const typeTotal = Object.values(typeCounts).reduce((sum, count) => sum + count, 0);

  return (
    <div className="analytics-overview-page">
      <Typography.Title level={3}>Analytics overview</Typography.Title>
      <Row gutter={[16, 16]}>
        <Col xs={12} md={6}>
          <Card loading={loading}>
            <Statistic title="Total submissions" value={data?.meta?.total ?? typeTotal} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card loading={loading}>
            <Statistic title="New" value={statusCounts.new ?? 0} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card loading={loading}>
            <Statistic title="Urgent" value={priorityCounts.urgent ?? 0} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card loading={loading}>
            <Statistic title="Missing product" value={typeCounts.missing_product ?? 0} />
          </Card>
        </Col>
        <Col xs={24}>
          <Card
            title="30-day submissions"
            extra={<span className="muted">{data?.meta?.days ?? 30} days</span>}
            loading={loading}
          >
            <DailyTrend meta={data?.meta ?? { total: 0, days: 30, from: '', to: '' }} points={data?.trend ?? []} />
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="Status breakdown" loading={loading}>
            <CountBars counts={statusCounts} />
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="Priority breakdown" loading={loading}>
            <CountBars counts={priorityCounts} />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
