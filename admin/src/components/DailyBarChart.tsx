import { theme } from 'antd';
import { useState } from 'react';
import { formatCompact, formatNumber } from '../utils/format';

export interface ChartPoint {
  date: string;
  value: number;
  /** Thong tin phu trong tooltip (vd "3 orders"). */
  note?: string;
}

/** "2026-07-26" -> "26/07". */
function shortDate(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

interface DailyBarChartProps {
  data: ChartPoint[];
  color: string;
  /** Don vi trong tooltip/aria (vd "posts", "VND"). */
  unit: string;
  /** Dinh dang gia tri trong tooltip + nhan cot cao nhat (mac dinh 12,345). */
  formatValue?: (n: number) => string;
}

/**
 * Bieu do cot 1 series (SVG thuan, khong them thu vien) — dung chung Dashboard + Top-up history:
 * cot mong bo goc 4px o DINH (neo baseline), grid ngang mo, tooltip khi hover HOAC focus ban phim,
 * nhan truc tiep CHI o cot cao nhat (selective label). Mau chu/luoi lay tu theme token.
 */
export function DailyBarChart({ data, color, unit, formatValue = formatNumber }: DailyBarChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const { token } = theme.useToken();

  const W = 460;
  const H = 200;
  const PAD = { top: 18, right: 8, bottom: 26, left: 38 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  if (data.length === 0) {
    return null;
  }

  const rawMax = Math.max(...data.map((d) => d.value), 1);
  // Tran truc "dep": boi so cua 1/2/5/10... >= max
  const niceMax = (() => {
    const pow = 10 ** Math.floor(Math.log10(rawMax));
    for (const m of [1, 2, 5, 10]) {
      if (m * pow >= rawMax) {
        return m * pow;
      }
    }
    return 10 * pow;
  })();

  const band = plotW / data.length;
  const barW = Math.min(30, band * 0.55);
  const y = (v: number) => PAD.top + plotH - (v / niceMax) * plotH;
  const maxIdx = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);
  // Chi ve gridline co nhan NGUYEN (du lieu la so dem — nhan 2.5 gay kho hieu)
  const gridValues = [niceMax / 2, niceMax].filter((v) => Number.isInteger(v));

  return (
    <div style={{ position: 'relative' }}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        style={{ width: '100%', height: 'auto', display: 'block' }}
        role="img"
        aria-label={data.map((d) => `${shortDate(d.date)}: ${formatValue(d.value)} ${unit}`).join(', ')}
      >
        {/* Grid ngang mo + nhan gia tri truc y */}
        {gridValues.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke={token.colorBorderSecondary}
              strokeWidth={1}
            />
            <text
              x={PAD.left - 6}
              y={y(v) + 4}
              textAnchor="end"
              fontSize={11}
              fill={token.colorTextTertiary}
            >
              {formatCompact(v)}
            </text>
          </g>
        ))}
        {/* Truc hoanh (baseline) */}
        <line
          x1={PAD.left}
          x2={W - PAD.right}
          y1={y(0)}
          y2={y(0)}
          stroke={token.colorBorder}
          strokeWidth={1}
        />

        {data.map((d, i) => {
          const cx = PAD.left + band * i + band / 2;
          const barH = Math.max((d.value / niceMax) * plotH, 0);
          const top = y(d.value);
          const r = Math.min(4, barH); // bo goc DINH cot, khong bo o baseline
          const path =
            barH === 0
              ? ''
              : `M ${cx - barW / 2} ${y(0)}
                 L ${cx - barW / 2} ${top + r}
                 Q ${cx - barW / 2} ${top} ${cx - barW / 2 + r} ${top}
                 L ${cx + barW / 2 - r} ${top}
                 Q ${cx + barW / 2} ${top} ${cx + barW / 2} ${top + r}
                 L ${cx + barW / 2} ${y(0)} Z`;
          return (
            <g key={d.date}>
              {barH > 0 && <path d={path} fill={color} opacity={hover === i ? 1 : 0.85} />}
              {/* Nhan truc tiep: CHI cot cao nhat (khi co du lieu) */}
              {i === maxIdx && d.value > 0 && (
                <text
                  x={cx}
                  y={top - 5}
                  textAnchor="middle"
                  fontSize={11}
                  fontWeight={600}
                  fill={token.colorTextSecondary}
                >
                  {formatCompact(d.value)}
                </text>
              )}
              <text
                x={cx}
                y={H - 8}
                textAnchor="middle"
                fontSize={11}
                fill={hover === i ? token.colorText : token.colorTextTertiary}
              >
                {shortDate(d.date)}
              </text>
              {/* Vung hover to hon cot (hit target) — focus duoc bang Tab de xem tooltip */}
              <rect
                x={PAD.left + band * i}
                y={PAD.top}
                width={band}
                height={plotH}
                fill="transparent"
                tabIndex={0}
                style={{ cursor: 'default' }}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              />
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div
          role="tooltip"
          style={{
            position: 'absolute',
            left: `${((PAD.left + band * hover + band / 2) / W) * 100}%`,
            top: 0,
            transform: 'translate(-50%, -4px)',
            background: token.colorBgSpotlight,
            color: token.colorTextLightSolid,
            borderRadius: token.borderRadius,
            padding: '4px 10px',
            fontSize: 12,
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            boxShadow: token.boxShadowSecondary,
          }}
        >
          {shortDate(data[hover].date)} · {formatValue(data[hover].value)} {unit}
          {data[hover].note && ` · ${data[hover].note}`}
        </div>
      )}
    </div>
  );
}
