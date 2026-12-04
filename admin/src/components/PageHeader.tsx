import { Flex, Typography } from 'antd';
import type { ReactNode } from 'react';

interface PageHeaderProps {
  title: ReactNode;
  /** Mo ta ngan duoi tieu de (tuy chon). */
  description?: ReactNode;
  /** Nut hanh dong chinh ben phai (vd "Add item"). */
  extra?: ReactNode;
}

/** Tieu de trang thong nhat: title + mo ta ben trai, hanh dong ben phai, cach noi dung 16px. */
export function PageHeader({ title, description, extra }: PageHeaderProps) {
  return (
    <Flex justify="space-between" align="flex-start" gap={16} wrap="wrap" style={{ marginBottom: 16 }}>
      <div>
        <Typography.Title level={4} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {description && (
          <Typography.Text type="secondary" style={{ display: 'block', marginTop: 4 }}>
            {description}
          </Typography.Text>
        )}
      </div>
      {extra && <div>{extra}</div>}
    </Flex>
  );
}
