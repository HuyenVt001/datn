import {
  CameraOutlined,
  CheckCircleOutlined,
  FireOutlined,
  ShoppingOutlined,
  HeartOutlined,
  MessageOutlined,
  RobotOutlined,
  TeamOutlined,
  ShoppingCartOutlined,
  TrophyOutlined,
  UsergroupAddOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Card, Col, Row, Statistic, Typography, theme } from 'antd';
import type { ReactNode } from 'react';
import { getDailyStats, getStats } from '../api/admin.api';
import { DailyBarChart } from '../components/DailyBarChart';
import { PageHeader } from '../components/PageHeader';

interface StatCard {
  title: string;
  value?: number;
  icon: ReactNode;
}

/**
 * Mau bieu do da validate bang dataviz validator (light + dark deu PASS):
 * nau cam #A85A1E (bai dang — gan brand #8C6239), xanh duong #0C7BB3 (user moi).
 */
const CHART_COLORS = { moments: '#A85A1E', newUsers: '#0C7BB3' };

/** Nhan nhom nho in hoa phia tren moi cum the. */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Typography.Text
      type="secondary"
      strong
      style={{
        display: 'block',
        marginBottom: 8,
        fontSize: 12,
        letterSpacing: 0.5,
        textTransform: 'uppercase',
      }}
    >
      {children}
    </Typography.Text>
  );
}

/** Trang tổng quan: thẻ thống kê + biểu đồ 7 ngày (GET /admin/stats + /admin/stats/daily). */
export function DashboardPage() {
  const { data, isLoading, error: statsError } = useQuery({
    queryKey: ['admin-stats'],
    queryFn: getStats,
  });
  const {
    data: daily,
    isLoading: loadingDaily,
    error: dailyError,
  } = useQuery({
    queryKey: ['admin-stats-daily'],
    queryFn: () => getDailyStats(7),
  });
  const loadError = (statsError ?? dailyError) as Error | null;
  const { token } = theme.useToken();

  // Chia 3 nhom (cong dong / hoat dong hom nay / shop + AI tich luy) de doc nhanh hon 11 the ngang hang
  const groups: { title: string; cards: StatCard[] }[] = [
    {
      title: 'Community',
      cards: [
        { title: 'Users', value: data?.users, icon: <TeamOutlined /> },
        { title: 'Posts', value: data?.moments, icon: <CameraOutlined /> },
        { title: 'Messages', value: data?.messages, icon: <MessageOutlined /> },
        { title: 'Friend pairs', value: data?.friendships, icon: <HeartOutlined /> },
        { title: 'Group chats', value: data?.chatGroups, icon: <UsergroupAddOutlined /> },
        // Shop (2026-11-15 — thay luot quay gacha)
        { title: 'Total purchases', value: data?.shopPurchasesTotal, icon: <ShoppingOutlined /> },
      ],
    },
    {
      title: 'Today',
      cards: [
        { title: 'Posts', value: data?.momentsToday, icon: <FireOutlined /> },
        { title: 'Quest completions', value: data?.questCompletionsToday, icon: <TrophyOutlined /> },
        { title: 'Purchases', value: data?.shopPurchasesToday, icon: <ShoppingCartOutlined /> },
        // Quest AI (2026-08-16): so lan AI xac minh anh hom nay va so lan khop (quest AI tick)
        { title: 'AI photo verifications', value: data?.aiVerificationsToday, icon: <RobotOutlined /> },
        { title: 'AI quests matched', value: data?.aiMatchedToday, icon: <CheckCircleOutlined /> },
      ],
    },
  ];

  return (
    <div>
      <PageHeader title="Overview" description="Platform totals, today's activity and the last 7 days." />
      {loadError && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Couldn't load statistics."
          description={loadError.message}
        />
      )}
      {groups.map((group) => (
        <section key={group.title} style={{ marginBottom: 24 }}>
          <SectionLabel>{group.title}</SectionLabel>
          <Row gutter={[16, 16]}>
            {group.cards.map((card) => (
              <Col
                key={card.title}
                xs={12}
                md={8}
                // 6 the -> 6 cot; 5 the -> moi the 20% (lap day 1 hang tren man rong)
                xl={group.cards.length === 5 ? { flex: '20%' } : 4}
              >
                <Card size="small" loading={isLoading} style={{ height: '100%' }}>
                  <Statistic
                    title={card.title}
                    value={card.value ?? 0}
                    prefix={<span style={{ color: token.colorPrimary, marginRight: 4 }}>{card.icon}</span>}
                  />
                </Card>
              </Col>
            ))}
          </Row>
        </section>
      ))}
      <SectionLabel>Last 7 days</SectionLabel>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card title="Posts per day" loading={loadingDaily}>
            {daily && (
              <DailyBarChart
                data={daily.map((d) => ({ date: d.date, value: d.moments }))}
                color={CHART_COLORS.moments}
                unit="posts"
              />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <Card title="New users per day" loading={loadingDaily}>
            {daily && (
              <DailyBarChart
                data={daily.map((d) => ({ date: d.date, value: d.newUsers }))}
                color={CHART_COLORS.newUsers}
                unit="new users"
              />
            )}
          </Card>
        </Col>
      </Row>
    </div>
  );
}
