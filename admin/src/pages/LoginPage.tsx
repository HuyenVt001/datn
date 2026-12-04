import { CameraOutlined, LockOutlined, MailOutlined } from '@ant-design/icons';
import { App as AntApp, Avatar, Button, Card, Form, Input, Typography, theme } from 'antd';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

interface LoginForm {
  email: string;
  password: string;
}

/** Doi loi Firebase (code tieng Anh) sang thong bao tieng Viet than thien. */
function friendlyError(err: unknown): string {
  const code = (err as { code?: string })?.code;
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/invalid-email':
      return 'Invalid email.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts, please try again later.';
    case 'auth/network-request-failed':
      return 'Network error — check the connection to Firebase.';
    default:
      // Loi tu server (GET /auth/admin/me — vd khong co quyen admin) da la cau than thien
      return err instanceof Error ? err.message : 'Sign-in failed.';
  }
}

export function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const navigate = useNavigate();
  const { message } = AntApp.useApp();
  const [loading, setLoading] = useState(false);
  const { token } = theme.useToken();

  // Da dang nhap roi thi khoi vao lai trang login
  if (isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  const onFinish = async (values: LoginForm) => {
    setLoading(true);
    try {
      await login(values.email, values.password);
      navigate('/', { replace: true });
    } catch (err) {
      message.error(friendlyError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        // nen kem am (cung tong nau brand)
        background: '#f5f0ea',
      }}
    >
      <Card style={{ width: '100%', maxWidth: 380 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <Avatar
            shape="square"
            size={48}
            icon={<CameraOutlined />}
            style={{ background: token.colorPrimary, marginBottom: 12 }}
          />
          <Typography.Title level={3} style={{ marginTop: 0, marginBottom: 4 }}>
            Snapget Admin
          </Typography.Title>
          <Typography.Text type="secondary">Sign in with an admin account</Typography.Text>
        </div>
        <Form<LoginForm> layout="vertical" onFinish={(values) => void onFinish(values)}>
          <Form.Item
            name="email"
            label="Email"
            rules={[
              { required: true, message: 'Enter the admin email.' },
              { type: 'email', message: 'Invalid email.' },
            ]}
          >
            <Input
              prefix={<MailOutlined />}
              placeholder="admin@example.com"
              autoComplete="username"
              autoFocus
            />
          </Form.Item>
          <Form.Item
            name="password"
            label="Password"
            rules={[{ required: true, message: 'Enter the password.' }]}
          >
            <Input.Password
              prefix={<LockOutlined />}
              placeholder="••••••••"
              autoComplete="current-password"
            />
          </Form.Item>
          <Button type="primary" htmlType="submit" size="large" block loading={loading}>
            Sign in
          </Button>
        </Form>
      </Card>
    </div>
  );
}
