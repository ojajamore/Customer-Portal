import { useGetIdentity } from '@refinedev/core';
import { Card, Typography } from 'antd';

type Identity = { email?: string; username?: string };

export default function HomePage() {
  const { data: identity } = useGetIdentity<Identity>();

  return (
    <Card title="Dashboard operations">
      <Typography.Paragraph>
        Signed in as {identity?.email ?? identity?.username ?? 'manager'}.
      </Typography.Paragraph>
      <Typography.Paragraph type="secondary">
        Submission triage will appear here.
      </Typography.Paragraph>
    </Card>
  );
}
