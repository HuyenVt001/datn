import { StarFilled } from '@ant-design/icons';
import { Space, Typography } from 'antd';
import { formatNumber } from '../utils/format';

/** Mau vang cua dong Astrite (thay emoji ⭐ — emoji hien khac nhau giua cac he dieu hanh). */
export const ASTRITE_COLOR = '#D4A017';

/** Icon Astrite dung rieng (vd addonAfter cua InputNumber). */
export function AstriteIcon() {
  return <StarFilled style={{ color: ASTRITE_COLOR }} aria-label="Astrite" />;
}

/** So Astrite + icon, dung chung Users / Shop items / Shop history. */
export function AstriteAmount({ value, strong }: { value: number; strong?: boolean }) {
  return (
    <Space size={4} style={{ whiteSpace: 'nowrap' }}>
      <Typography.Text strong={strong}>{formatNumber(value)}</Typography.Text>
      <AstriteIcon />
    </Space>
  );
}
