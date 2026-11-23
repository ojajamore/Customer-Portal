import { Card, Empty, Typography } from 'antd';

export default function PlaceholderPage({ title }: { title: string }) {
  return (
    <Card title={title}>
      <Empty description="This workspace is ready for the next iteration." />
      <Typography.Paragraph type="secondary" className="muted">
        No records are shown here yet.
      </Typography.Paragraph>
    </Card>
  );
}
