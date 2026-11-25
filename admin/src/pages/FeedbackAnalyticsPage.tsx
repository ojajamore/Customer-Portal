import { useEffect, useState } from 'react';
import { Card, Col, Empty, Row, Statistic, Typography } from 'antd';
import { apiRequest } from '../lib/http';

type RatingPoint = { rating: number; count: number };
type CategoryPoint = { category: string; count: number };
type FeedbackAnalytics = {
  ratingDistribution: RatingPoint[];
  topCategories: CategoryPoint[];
  meta: { total: number; categories: number };
};

type BarRow = { key: string; label: string; count: number };

const labelForCategory = (category: string): string =>
  category
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

function HorizontalBars({ rows }: { rows: BarRow[] }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  if (rows.length === 0) return <Empty description="No data" />;
  return (
    <div className="feedback-bars">
      {rows.map((row) => (
        <div
          className="feedback-bar-row"
          key={row.key}
          role="img"
          aria-label={`${row.label}: ${row.count} responses`}
        >
          <span className="feedback-bar-label">{row.label}</span>
          <div className="feedback-bar-track">
            <div
              className="feedback-bar-fill"
              style={{ width: `${Math.round((row.count / max) * 100)}%` }}
            />
          </div>
          <strong>{row.count}</strong>
        </div>
      ))}
    </div>
  );
}

export default function FeedbackAnalyticsPage() {
  const [data, setData] = useState<FeedbackAnalytics | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiRequest<FeedbackAnalytics>('/api/manage/analytics/feedback')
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

  const ratings = data?.ratingDistribution ?? [];
  const categories = data?.topCategories ?? [];
  const totalRatings = ratings.reduce((sum, item) => sum + item.count, 0);
  const average = totalRatings
    ? (ratings.reduce((sum, item) => sum + item.rating * item.count, 0) / totalRatings).toFixed(1)
    : '—';
  const topCategory = categories.find((item) => item.count > 0);

  return (
    <div className="feedback-analysis-page">
      <Typography.Title level={3}>Feedback analysis</Typography.Title>
      <Row gutter={[16, 16]}>
        <Col xs={24} md={8}>
          <Card title="Summary" loading={loading}>
            <Statistic title="Ratings" value={data?.meta?.total ?? totalRatings} />
            <Statistic title="Average rating" value={average} suffix={totalRatings ? '/ 5' : undefined} />
            <Statistic title="Top category" value={topCategory ? labelForCategory(topCategory.category) : '—'} />
          </Card>
        </Col>
        <Col xs={24} md={16}>
          <Card
            title="Rating distribution"
            extra={<span className="muted">{data?.meta?.total ?? 0} ratings</span>}
            loading={loading}
          >
            <HorizontalBars
              rows={ratings.map((item) => ({
                key: `rating-${item.rating}`,
                label: `${item.rating} ${item.rating === 1 ? 'star' : 'stars'}`,
                count: item.count,
              }))}
            />
          </Card>
        </Col>
        <Col xs={24}>
          <Card
            title="Feedback categories"
            extra={<span className="muted">{data?.meta?.categories ?? 0} tracked</span>}
            loading={loading}
          >
            <HorizontalBars
              rows={categories.map((item) => ({
                key: item.category,
                label: labelForCategory(item.category),
                count: item.count,
              }))}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
