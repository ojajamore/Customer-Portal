import { useState } from 'react';
import { useLogin } from '@refinedev/core';
import { Alert, Button, Card, Form, Input, Typography } from 'antd';

type LoginVariables = { identifier: string; password: string };
type LoginResult = { success?: boolean; error?: { message?: string } };

export default function LoginPage() {
  const [loginError, setLoginError] = useState<string>();
  const { mutate: login, isLoading } = useLogin<LoginVariables>();

  return (
    <main className="login-page">
      <div className="login-shell">
        <img className="brand-logo" src="/ojaja-logo.png" alt="OjajaMore" />
        <Card title="OjajaMore manager sign in" className="login-card">
        <Typography.Paragraph type="secondary">
          Sign in with your Strapi manager account. Tailscale must be connected.
        </Typography.Paragraph>
        {loginError && (
          <Alert
            type="error"
            showIcon
            message="Sign in failed"
            description={loginError}
          />
        )}
        <Form<LoginVariables>
          layout="vertical"
          requiredMark={false}
          onFinish={(values) =>
            login(values, {
              onSuccess: (result: LoginResult) => {
                if (result?.success === false) {
                  setLoginError(result.error?.message ?? 'Check your email and password.');
                } else {
                  setLoginError(undefined);
                }
              },
              onError: (error: { message?: string }) =>
                setLoginError(error.message ?? 'Check your email and password.'),
            })
          }
        >
          <Form.Item
            label="Email"
            name="identifier"
            rules={[{ required: true, type: 'email', message: 'Enter your email address.' }]}
          >
            <Input autoComplete="username" inputMode="email" />
          </Form.Item>
          <Form.Item
            label="Password"
            name="password"
            rules={[{ required: true, message: 'Enter your password.' }]}
          >
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={isLoading}>
            Sign in
          </Button>
        </Form>
        </Card>
      </div>
    </main>
  );
}
