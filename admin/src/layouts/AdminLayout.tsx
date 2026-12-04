import {
  CameraOutlined,
  DashboardOutlined,
  DollarOutlined,
  HistoryOutlined,
  LogoutOutlined,
  PictureOutlined,
  RobotOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  TeamOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { Avatar, Button, Layout, Menu, Space, Typography, theme } from 'antd';
import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const { Header, Sider, Content } = Layout;

const MENU_ITEMS = [
  { key: '/', icon: <DashboardOutlined />, label: 'Overview' },
  { key: '/users', icon: <TeamOutlined />, label: 'Users' },
  { key: '/moments', icon: <CameraOutlined />, label: 'Posts' },
  { key: '/frames', icon: <PictureOutlined />, label: 'Frames' },
  {
    // Nhóm Cửa hàng (2026-11-15 — thay gacha): vật phẩm + gói nạp + 2 trang lịch sử
    key: 'shop-group',
    icon: <ShopOutlined />,
    label: 'Shop',
    children: [
      { key: '/shop', icon: <ShoppingOutlined />, label: 'Items' },
      { key: '/topup', icon: <WalletOutlined />, label: 'Top-up packages' },
      { key: '/shop-history', icon: <ShoppingCartOutlined />, label: 'Purchase history' },
      { key: '/topup-history', icon: <DollarOutlined />, label: 'Top-up history' },
    ],
  },
  { key: '/ai-verifications', icon: <RobotOutlined />, label: 'AI quest' },
  { key: '/logs', icon: <HistoryOutlined />, label: 'Audit log' },
];

/** Các trang thuộc nhóm Cửa hàng — mở sẵn submenu khi vào thẳng 1 trang trong nhóm. */
const SHOP_PATHS = ['/shop', '/topup', '/shop-history', '/topup-history'];

/** Ten trang hien tren header (breadcrumb ngan) — lay tu chinh MENU_ITEMS de khoi lech. */
const PAGE_TITLES: Record<string, { section?: string; title: string }> = (() => {
  const map: Record<string, { section?: string; title: string }> = {};
  for (const item of MENU_ITEMS) {
    if ('children' in item && item.children) {
      for (const child of item.children) {
        map[child.key] = { section: item.label, title: child.label };
      }
    } else {
      map[item.key] = { title: item.label };
    }
  }
  return map;
})();

/** Khung chung: sidebar menu + header (email + đăng xuất) + nội dung trang. */
export function AdminLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { email, logout } = useAuth();
  const { token: themeToken } = theme.useToken();
  const [collapsed, setCollapsed] = useState(false);

  // Menu active theo segment dau tien cua path
  const selectedKey = location.pathname === '/' ? '/' : `/${location.pathname.split('/')[1]}`;

  const pageTitle = PAGE_TITLES[selectedKey];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        breakpoint="lg"
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}
      >
        {/* Logo: thu gon chi con icon (tranh chu bi cat) */}
        <div
          style={{
            height: 48,
            margin: 12,
            display: 'flex',
            alignItems: 'center',
            justifyContent: collapsed ? 'center' : 'flex-start',
            gap: 10,
            paddingInline: collapsed ? 0 : 8,
            color: themeToken.colorTextLightSolid,
            fontWeight: 700,
            fontSize: 16,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
          }}
        >
          <Avatar
            shape="square"
            size={32}
            icon={<CameraOutlined />}
            style={{ background: themeToken.colorPrimary, flexShrink: 0 }}
          />
          {!collapsed && <span>Snapget Admin</span>}
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          defaultOpenKeys={SHOP_PATHS.includes(selectedKey) ? ['shop-group'] : []}
          items={MENU_ITEMS}
          onClick={(e) => navigate(e.key)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: themeToken.colorBgContainer,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            paddingInline: 24,
            borderBottom: `1px solid ${themeToken.colorBorderSecondary}`,
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          {/* Vi tri hien tai (nhom > trang) — giup dinh huong trong nhom Shop */}
          <Typography.Text ellipsis style={{ minWidth: 0 }}>
            {pageTitle?.section && (
              <Typography.Text type="secondary">{pageTitle.section} / </Typography.Text>
            )}
            <Typography.Text strong>{pageTitle?.title}</Typography.Text>
          </Typography.Text>
          <Space style={{ flexShrink: 0 }}>
            <Typography.Text type="secondary" ellipsis style={{ maxWidth: 240 }}>
              {email}
            </Typography.Text>
            <Button icon={<LogoutOutlined />} onClick={() => void handleLogout()}>
              Sign out
            </Button>
          </Space>
        </Header>
        <Content style={{ margin: 'clamp(12px, 3vw, 24px)' }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
