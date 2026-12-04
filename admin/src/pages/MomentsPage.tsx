import { DeleteOutlined, PlayCircleOutlined, TeamOutlined } from '@ant-design/icons';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App as AntApp,
  Button,
  Card,
  Col,
  Empty,
  Pagination,
  Popconfirm,
  Row,
  Spin,
  Tag,
  Typography,
} from 'antd';
import { useEffect, useState } from 'react';
import { deleteMoment, listMoments } from '../api/admin.api';
import { PageHeader } from '../components/PageHeader';
import { formatDateTime } from '../utils/format';

const PAGE_SIZE = 12;

/** URL video Cloudinary (.mp4...) khong render duoc bang <img>. */
function isVideo(moment: { contentType: string; mediaUrl: string }): boolean {
  return moment.contentType === 'VIDEO' || /\.(mp4|webm|mov)(\?|$)/i.test(moment.mediaUrl);
}

/** Trang kiểm duyệt bài đăng: lưới bài mới nhất của mọi user + xóa bài vi phạm. */
export function MomentsPage() {
  const { message } = AntApp.useApp();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const { data, isFetching, error } = useQuery({
    queryKey: ['admin-moments', page],
    queryFn: () => listMoments({ page, limit: PAGE_SIZE }),
    placeholderData: keepPreviousData,
  });

  // Xoa bai cuoi cung cua trang cuoi -> trang hien tai rong nhung van con bai:
  // lui ve trang cuoi con du lieu, tranh ket o "No posts yet" khong co pager.
  useEffect(() => {
    if (data && data.items.length === 0 && page > 1) {
      setPage(Math.max(1, Math.ceil(data.total / PAGE_SIZE)));
    }
  }, [data, page]);

  const deleteMutation = useMutation({
    mutationFn: (momentId: string) => deleteMoment(momentId),
    onSuccess: () => {
      message.success('Violating post deleted.');
      void queryClient.invalidateQueries({ queryKey: ['admin-moments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    },
    onError: (err: Error) => message.error(err.message),
  });

  return (
    <div>
      <PageHeader
        title="Post moderation"
        description="Newest posts from all users. Click a photo to open it full size."
      />

      {error && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message="Couldn't load posts."
          description={(error as Error).message}
        />
      )}

      {isFetching && !data ? (
        <div style={{ textAlign: 'center', padding: 48 }}>
          <Spin />
        </div>
      ) : !data || data.items.length === 0 ? (
        !error && <Empty description="No posts yet." />
      ) : (
        <>
          <Row gutter={[16, 16]}>
            {data.items.map((moment) => (
              <Col key={moment.momentId} xs={24} sm={12} md={8} lg={6}>
                <Card
                  size="small"
                  cover={
                    isVideo(moment) ? (
                      <a
                        href={moment.mediaUrl}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Play video by ${moment.authorName}`}
                      >
                        <div
                          style={{
                            height: 200,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 8,
                            alignItems: 'center',
                            justifyContent: 'center',
                            background: '#141414',
                            color: '#fff',
                            fontSize: 42,
                          }}
                        >
                          <PlayCircleOutlined />
                          <span style={{ fontSize: 12, opacity: 0.75 }}>Video — open to play</span>
                        </div>
                      </a>
                    ) : (
                      <a href={moment.mediaUrl} target="_blank" rel="noreferrer">
                        <img
                          src={moment.mediaUrl}
                          alt={moment.caption || `Post by ${moment.authorName}`}
                          loading="lazy"
                          decoding="async"
                          style={{
                            height: 200,
                            width: '100%',
                            objectFit: 'cover',
                            display: 'block',
                            background: '#f0f0f0',
                          }}
                        />
                      </a>
                    )
                  }
                  actions={[
                    <Popconfirm
                      key="delete"
                      title="Delete this post?"
                      description="The post + its views/reactions will be permanently deleted."
                      okText="Delete"
                      cancelText="Cancel"
                      okButtonProps={{ danger: true }}
                      onConfirm={() => deleteMutation.mutate(moment.momentId)}
                    >
                      <Button
                        type="text"
                        danger
                        size="small"
                        icon={<DeleteOutlined />}
                        loading={
                          deleteMutation.isPending && deleteMutation.variables === moment.momentId
                        }
                      >
                        Delete post
                      </Button>
                    </Popconfirm>,
                  ]}
                >
                  <Card.Meta
                    title={
                      <span title={moment.authorName}>
                        {moment.authorName}
                        {moment.coopUserId && (
                          <Tag color="purple" style={{ marginLeft: 8 }}>
                            <TeamOutlined /> Co-op
                          </Tag>
                        )}
                      </span>
                    }
                    description={
                      <>
                        {moment.caption && (
                          <Typography.Paragraph
                            ellipsis={{ rows: 1 }}
                            style={{ marginBottom: 4 }}
                          >
                            “{moment.caption}”
                          </Typography.Paragraph>
                        )}
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {formatDateTime(moment.postTime)}
                        </Typography.Text>
                      </>
                    }
                  />
                </Card>
              </Col>
            ))}
          </Row>
          <Pagination
            align="center"
            style={{ marginTop: 24 }}
            current={page}
            pageSize={PAGE_SIZE}
            total={data.total}
            onChange={setPage}
            showSizeChanger={false}
            showTotal={(total) => `${total} posts total`}
          />
        </>
      )}
    </div>
  );
}
