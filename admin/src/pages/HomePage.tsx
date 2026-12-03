import { useEffect, useMemo, useState } from 'react';
import { useGetIdentity } from '@refinedev/core';
import { ArrowRightOutlined, CheckCircleOutlined, QrcodeOutlined } from '@ant-design/icons';
import { Badge, Button, Card, Col, Empty, Row, Statistic, Tag, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { useCategories } from '../lib/options';
import { apiRequest } from '../lib/http';

type Identity = { email?: string; username?: string };

type OverviewAnalytics = {
  counts: {
    type: Record<string, number>;
    status: Record<string, number>;
    priority: Record<string, number>;
  };
  trend: { date: string; count: number }[];
  meta: { total: number; days: number; from: string; to: string };
};

type CountResponse = { meta?: { total?: number } };

type Snapshot = {
  overview: OverviewAnalytics | null;
  suggestions: number | null;
  groups: number | null;
};

const POSTER_LINK = 'https://yvos-feedback.pages.dev/?src=poster';

const greeting = (): string => {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
};

export default function HomePage() {
  const { data: identity } = useGetIdentity<Identity>();
  const categories = useCategories();
  const [snapshot, setSnapshot] = useState<Snapshot>({
    overview: null,
    suggestions: null,
    groups: null,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      apiRequest<OverviewAnalytics>('/api/manage/analytics/overview'),
      apiRequest<CountResponse>('/api/manage/match-suggestions', {
        params: { status: 'suggested', pageSize: 1 },
      }),
      apiRequest<CountResponse>('/api/manage/demand-groups'),
    ]).then(([overviewResult, suggestionsResult, groupsResult]) => {
      if (!active) return;
      setSnapshot({
        overview: overviewResult.status === 'fulfilled' ? overviewResult.value : null,
        suggestions: suggestionsResult.status === 'fulfilled' ? suggestionsResult.value.meta?.total ?? 0 : null,
        groups: groupsResult.status === 'fulfilled' ? groupsResult.value.meta?.total ?? 0 : null,
      });
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const overview = snapshot.overview;
  const total = overview?.meta?.total ?? 0;
  const newCount = overview?.counts?.status?.new ?? 0;
  const urgentCount = overview?.counts?.priority?.urgent ?? 0;
  const missingCount = overview?.counts?.type?.missing_product ?? 0;
  const suggestions = snapshot.suggestions ?? 0;
  const groups = snapshot.groups ?? 0;
  const trend = useMemo(() => (overview?.trend ?? []).slice(-7), [overview]);
  const trendMax = Math.max(1, ...trend.map((point) => point.count));

  const setup = [
    {
      key: 'qr',
      title: 'Place the QR poster',
      detail: 'The in-store poster is ready for printing and store placement.',
      done: false,
      to: '',
      label: 'Open feedback form',
      href: POSTER_LINK,
    },
    {
      key: 'categories',
      title: 'Confirm categories',
      detail: 'Categories drive filters, reports and product grouping.',
      done: categories.length > 0,
      to: '/category-settings',
      label: 'Review categories',
    },
    {
      key: 'triage',
      title: 'Clear the triage queue',
      detail: 'Give each new submission a status and priority.',
      done: total > 0 && newCount === 0,
      to: '/submissions',
      label: 'Open submissions',
    },
    {
      key: 'matches',
      title: 'Review product matches',
      detail: 'Confirm, reject or split suggestions into demand groups.',
      done: suggestions === 0,
      to: '/match-suggestions',
      label: 'Review matches',
    },
  ];

  const attention = [
    { key: 'new', label: 'New feedback waiting', value: newCount, to: '/submissions' },
    { key: 'urgent', label: 'Urgent items', value: urgentCount, to: '/submissions' },
    { key: 'matches', label: 'Pending matches', value: suggestions, to: '/match-suggestions' },
  ].filter((item) => item.value > 0);

  return (
    <div className="home-page">
      <Card className="home-hero">
        <div className="home-hero-body">
          <div>
            <div className="home-eyebrow">Operations home</div>
            <Typography.Title level={2}>
              {greeting()}, {identity?.email ?? identity?.username ?? 'manager'}.
            </Typography.Title>
            <Typography.Paragraph type="secondary">
              Start here each day: check the numbers, clear the queue, confirm product matches, then
              export what the team needs.
            </Typography.Paragraph>
          </div>
          <Badge
            color={total > 0 ? '#237804' : '#ad6800'}
            text={total > 0 ? 'Feedback is flowing' : 'Waiting for first submission'}
          />
        </div>
      </Card>

      <Row gutter={[16, 16]} className="home-kpis">
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="Total feedback" value={total} />
          </Card>
        </Col>
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="New" value={newCount} />
          </Card>
        </Col>
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="Urgent" value={urgentCount} />
          </Card>
        </Col>
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="Missing product" value={missingCount} />
          </Card>
        </Col>
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="Pending matches" value={suggestions} />
          </Card>
        </Col>
        <Col xs={12} md={8} lg={4}>
          <Card loading={loading}>
            <Statistic title="Demand groups" value={groups} />
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]} className="home-grid">
        <Col xs={24} lg={14}>
          <Card title="Setup checklist" className="home-card">
            <div className="setup-list">
              {setup.map((item, index) => (
                <div className="setup-step" key={item.key}>
                  <div className="setup-step-number">{index + 1}</div>
                  <div className="setup-step-body">
                    <div className="setup-step-title">
                      {item.title}
                      {item.done ? (
                        <Tag icon={<CheckCircleOutlined />} color="success">
                          Done
                        </Tag>
                      ) : null}
                    </div>
                    <div className="muted">{item.detail}</div>
                    {item.href ? (
                      <a href={item.href} target="_blank" rel="noreferrer">
                        {item.label} <ArrowRightOutlined />
                      </a>
                    ) : (
                      <Link to={item.to}>
                        {item.label} <ArrowRightOutlined />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card title="Needs attention" className="home-card">
            {attention.length === 0 ? (
              <Empty description="Nothing urgent right now" />
            ) : (
              <div className="attention-list">
                {attention.map((item) => (
                  <Link className="attention-row" to={item.to} key={item.key}>
                    <span>{item.label}</span>
                    <strong>{item.value}</strong>
                  </Link>
                ))}
              </div>
            )}
          </Card>

          <Card title="Last 7 days" className="home-card">
            {trend.length === 0 ? (
              <Empty description="No submissions yet" />
            ) : (
              <div className="home-trend">
                <div className="home-trend-chart" role="group" aria-label="Daily submissions for the last seven days">
                  {trend.map((point) => (
                    <div
                      className="home-trend-bar"
                      key={point.date}
                      role="img"
                      aria-label={`${point.date}: ${point.count} submissions`}
                      title={`${point.date}: ${point.count}`}
                    >
                      <div
                        className="home-trend-fill"
                        style={{ height: `${Math.round((point.count / trendMax) * 100)}%` }}
                      />
                    </div>
                  ))}
                </div>
                <div className="daily-trend-axis">
                  <span>{trend[0].date}</span>
                  <span>{trend[trend.length - 1].date}</span>
                </div>
              </div>
            )}
          </Card>
        </Col>
      </Row>

      <Card title="QR entry point" className="home-card home-qr">
        <div className="home-qr-body">
          <QrcodeOutlined className="home-qr-icon" />
          <div className="home-qr-links">
            <Button type="link" href={POSTER_LINK} target="_blank" rel="noreferrer">
              In-store poster
            </Button>
          </div>
          <Typography.Text type="secondary">
            Print the generated QR poster; the link tags in-store feedback automatically.
          </Typography.Text>
        </div>
      </Card>

      <Card title="How to read this dashboard" className="home-card home-guide">
        <div className="home-guide-grid">
          <div>
            <strong>Submissions</strong>
            <p className="muted">Raw feedback from shoppers. Triage status, priority and spam here.</p>
          </div>
          <div>
            <strong>Demand groups</strong>
            <p className="muted">Manager-approved product requests used for ranking demand.</p>
          </div>
          <div>
            <strong>Match suggestions</strong>
            <p className="muted">System-produced proposals that wait for manager confirmation.</p>
          </div>
          <div>
            <strong>Analytics and reports</strong>
            <p className="muted">Aggregates for trends, feedback themes and CSV exports.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}
