// 管理后台仪表盘图表组件（Chart.js v4 封装，复用 package.json 既有依赖）
// 提供：TrendLineChart（折线）与 TypeDonutChart（环形）。
// 颜色一律取 CSS 变量（随主题切换），canvas 固定高度防布局跳动。

import { useEffect, useRef } from 'react';
import Chart from 'chart.js/auto';
import type { ChartConfiguration } from 'chart.js';

/** 读取 CSS 变量当前值（canvas 绘制需具体色值，不能直接传 var()） */
function cssVar(name: string, fallback: string): string {
  if (typeof document === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

interface TrendLineChartProps {
  /** 横轴标签（日期 MM-DD） */
  labels: string[];
  /** 纵轴数值 */
  values: number[];
  /** 折线颜色 CSS 变量名，如 '--color-primary' */
  colorVar?: string;
  height?: number;
  title?: string;
}

/** 折线图：消息量 / 用户增长趋势 */
export function TrendLineChart({
  labels,
  values,
  colorVar = '--color-primary',
  height = 220,
  title,
}: TrendLineChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const color = cssVar(colorVar, '#0077CC');
    const cfg: ChartConfiguration<'line'> = {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: title || '数量',
            data: values,
            borderColor: color,
            backgroundColor: `${color}22`,
            borderWidth: 2,
            tension: 0.3,
            fill: true,
            pointRadius: labels.length > 20 ? 0 : 2,
            pointHoverRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => String(items[0]?.label ?? ''),
            },
          },
        },
        scales: {
          x: {
            ticks: {
              color: cssVar('--color-text-light', '#4A6A85'),
              maxRotation: 0,
              autoSkip: true,
              maxTicksLimit: labels.length > 20 ? 10 : labels.length,
              font: { size: 11 },
            },
            grid: { display: false },
          },
          y: {
            beginAtZero: true,
            ticks: {
              color: cssVar('--color-text-light', '#4A6A85'),
              precision: 0,
              font: { size: 11 },
            },
            grid: { color: cssVar('--color-divider', '#E0EAF0') },
          },
        },
      },
    };
    chartRef.current = new Chart(canvasRef.current, cfg);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [labels, values, colorVar, title]);

  return (
    <div style={{ height, position: 'relative' }}>
      <canvas ref={canvasRef} />
    </div>
  );
}

interface TypeDonutChartProps {
  /** 数据项：类型名 + 数量 */
  items: { label: string; value: number; colorVar?: string }[];
  height?: number;
  title?: string;
}

const DONUT_PALETTE = [
  '--color-primary',
  '--color-success',
  '--color-info',
  '--color-warning',
  '--color-error',
  '--color-text-light',
];

/** 环形图：消息类型分布 */
export function TypeDonutChart({ items, height = 220, title }: TypeDonutChartProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<Chart | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const total = items.reduce((s, i) => s + i.value, 0);
    const cfg: ChartConfiguration<'doughnut'> = {
      type: 'doughnut',
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            data: items.map((i) => i.value),
            backgroundColor: items.map((i, idx) =>
              cssVar(i.colorVar || DONUT_PALETTE[idx % DONUT_PALETTE.length], '#0077CC'),
            ),
            borderColor: cssVar('--color-card', '#FFFFFF'),
            borderWidth: 2,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '62%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              color: cssVar('--color-text-secondary', '#1A2D44'),
              boxWidth: 12,
              boxHeight: 12,
              font: { size: 11 },
              padding: 10,
            },
          },
          tooltip: {
            callbacks: {
              label: (item) => {
                const v = item.parsed ?? 0;
                const pct = total > 0 ? ((v / total) * 100).toFixed(1) : '0.0';
                return ` ${item.label}: ${v}（${pct}%）`;
              },
            },
          },
        },
      },
    };
    chartRef.current = new Chart(canvasRef.current, cfg);
    return () => {
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [items, title]);

  return (
    <div style={{ height, position: 'relative' }}>
      <canvas ref={canvasRef} />
    </div>
  );
}
