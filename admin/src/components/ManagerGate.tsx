import { useGetIdentity } from '@refinedev/core';
import { Result, Spin } from 'antd';
import type { ReactNode } from 'react';

type Identity = {
  email?: string;
  username?: string;
  role?: { name?: string; type?: string } | string;
};

const roleName = (identity?: Identity): string | undefined => {
  if (!identity?.role) return undefined;
  return typeof identity.role === 'string' ? identity.role : identity.role.name;
};

export default function ManagerGate({ children }: { children: ReactNode }) {
  const { data: identity, isLoading } = useGetIdentity<Identity>();

  if (isLoading) return <Spin className="app-spinner" tip="Checking access" />;

  const role = roleName(identity);
  if (role && role !== 'Manager') {
    return (
      <Result
        status="403"
        title="Manager access required"
        subTitle="Your account cannot open the operations dashboard."
      />
    );
  }

  return <>{children}</>;
}
