// 管理后台仪表盘：核心指标优化（三行布局 + 可选实时活动流）
// 数据源：GET /chat/admin/dashboard（单端点首屏聚合，adminApi.dashboard）
// 行1 KPI：在线用户 / 今日消息 / 今日新增用户 / 今日活跃会话
// 行2 趋势与分布：消息量折线 + 用户增长折线（7/30 天共用切换）+ 消息类型环形图
// 行3 治理与异常：待审核队列（表格）+ 举报处理进度 + 封禁/限制用户
// 活动流：最近注册用户 / 最近消息（脱敏）/ 管理操作日志（后端不可用时隐藏）

import { useCallback, useEffect, useState } from 'react';
import {
  Zap,
  MessageSquare,
  UserPlus,
  Layers,
  BarChart3,
  TrendingUp,
  PieChart,
  ClipboardList,
  ShieldAlert,
  Ban,
  Activity,
  Users,
  RefreshCw,
  Inbox,
  ScrollText,
} from 'lucide-react';
import { adminApi } from '../../lib/api';
import { useApp } from '../../lib/AppContext';
import type { DashboardData } from '../../types';
import { TrendLineChart, TypeDonutChart } from '../../components/admin/DashboardCharts';

// ============ 通用面板 ============

interface PanelProps {
  title: string;
  icon?: React.ReactNode;
  extra?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

function Panel({ title, icon, extra, children, className = '' }: PanelProps) {
  return (
    <div
      className={`p-4 md:p-5 ${className}`}
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="text-base font-semibold" style={{ color: 'var(--color-text)' }}>
            {title}
          </h2>
        </div>
        {extra}
      </div>
      {children}
    </div>
  );
}

// ============ 行1 KPI 卡 ============

interface KpiCardProps {
  label: string;
  value: number | string;
  sub?: string;
  icon: typeof Zap;
  tone: 'primary' | 'success' | 'warning' | 'info';
}

const TONE_STYLES: Record<KpiCardProps['tone'], { bg: string; color: string; border: string }> = {
  primary: {
    bg: 'var(--color-primary-light)',
    color: 'var(--color-primary)',
    border: 'var(--color-primary)',
  },
  success: {
    bg: 'var(--color-success-bg)',
    color: 'var(--color-success)',
    border: 'var(--color-success-light)',
  },
  warning: {
    bg: 'var(--color-warning-bg)',
    color: 'var(--color-warning)',
    border: 'var(--color-warning-light)',
  },
  info: {
    bg: 'var(--color-info-bg)',
    color: 'var(--color-info)',
    border: 'var(--color-info-light)',
  },
};

function KpiCard({ label, value, sub, icon: Icon, tone }: KpiCardProps) {
  const s = TONE_STYLES[tone];
  return (
    <div
      className="p-4 flex items-start gap-3"
      style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}
    >
      <div
        className="w-10 h-10 flex items-center justify-center flex-shrink-0"
        style={{ background: s.bg, color: s.color, border: `1px solid ${s.border}` }}
      >
        <Icon size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
          {label}
        </div>
        <div className="text-2xl font-bold mt-0.5 truncate" style={{ color: 'var(--color-text)' }}>
          {value}
        </div>
        {sub && (
          <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
            {sub}
          </div>
        )}
      </div>
    </div>
  );
}

// ============ 行3 小统计块 ============

function MiniStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | string;
  tone: 'warning' | 'success' | 'error' | 'muted';
}) {
  const bg: Record<string, string> = {
    warning: 'var(--color-warning-bg)',
    success: 'var(--color-success-bg)',
    error: 'var(--color-error-bg)',
    muted: 'var(--color-card-alt)',
  };
  const color: Record<string, string> = {
    warning: 'var(--color-warning)',
    success: 'var(--color-success)',
    error: 'var(--color-error)',
    muted: 'var(--color-text-secondary)',
  };
  return (
    <div className="p-3 flex-1 min-w-[120px]" style={{ background: bg[tone] }}>
      <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
        {label}
      </div>
      <div className="text-xl font-bold mt-0.5" style={{ color: color[tone] }}>
        {value}
      </div>
    </div>
  );
}

// ============ 文案映射 ============

/** 消息类型中文标签（type 白名单 text/bbcode/markdown/dice/pat/system，未知值原样展示） */
const TYPE_LABELS: Record<string, string> = {
  text: '文字',
  bbcode: 'BBCode',
  markdown: 'Markdown',
  dice: '骰子',
  pat: '拍一拍',
  system: '系统',
};

const SOURCE_LABELS: Record<string, string> = {
  private: '私信',
  group: '群聊',
  room: '房间',
};

/** 待审核队列模块标签（后端 module 值：wall / bottle / moments） */
const MODULE_LABELS: Record<string, string> = {
  wall: '表白墙',
  bottle: '漂流瓶',
  moments: '朋友圈',
};

type TrendRange = '7d' | '30d';

// ============ 页面 ============

export function AdminDashboardPage() {
  const { addToast } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<TrendRange>('7d');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await adminApi.dashboard());
    } catch (err) {
      addToast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    void load();
  }, [load]);

  const msgsSeries =
    (range === '7d' ? (data?.trends?.msgs_7d ?? []) : (data?.trends?.msgs_30d ?? []));
  const usersSeries =
    (range === '7d' ? (data?.trends?.users_7d ?? []) : (data?.trends?.users_30d ?? []));

  const typeItems = (data?.trends?.type_dist ?? []).map((t) => ({
    label: TYPE_LABELS[t.type] ?? t.type,
    value: t.count,
  }));
  const typeTotal = typeItems.reduce((s, i) => s + i.value, 0);

  const activeSessions =
    (data?.kpi.today_active_groups ?? 0) + (data?.kpi.today_active_rooms ?? 0);

  const rangeToggle = (
    <div className="flex gap-1.5">
      {(['7d', '30d'] as const).map((r) => (
        <button
          key={r}
          onClick={() => setRange(r)}
          className={`btn btn-sm ${range === r ? 'btn-primary' : ''}`}
        >
          {r === '7d' ? '近 7 天' : '近 30 天'}
        </button>
      ))}
    </div>
  );

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-5">
      {/* 标题行 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-lg md:text-xl font-bold flex items-center gap-2"
            style={{ color: 'var(--color-text)' }}
          >
            <BarChart3 size={20} style={{ color: 'var(--color-primary)' }} /> 仪表盘
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-light)' }}>
            核心指标 · 趋势分布 · 治理异常
          </p>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="btn btn-sm"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> 刷新
        </button>
      </div>

      {loading && !data ? (
        <div
          className="py-24 text-center text-sm"
          style={{ color: 'var(--color-text-muted)' }}
        >
          数据加载中…
        </div>
      ) : !data ? (
        <div
          className="py-16 text-center"
          style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}
        >
          <p className="text-sm" style={{ color: 'var(--color-text-light)' }}>
            数据加载失败
          </p>
          <button onClick={() => void load()} className="btn btn-sm mt-3">
            重试
          </button>
        </div>
      ) : (
        <>
          {/* ===== 行1：首屏 KPI ===== */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              label="当前在线用户"
              value={data.kpi.online}
              sub="5 分钟内活跃 · 多端去重"
              icon={Zap}
              tone="warning"
            />
            <KpiCard
              label="今日消息总量"
              value={data.kpi.today_messages.total}
              sub={`私信 ${data.kpi.today_messages.private} · 群 ${data.kpi.today_messages.group} · 房间 ${data.kpi.today_messages.room}`}
              icon={MessageSquare}
              tone="success"
            />
            <KpiCard
              label="今日新增用户"
              value={data.kpi.today_new_users}
              sub={`累计 ${data.kpi.total_users} 用户 · ${data.kpi.total_rooms} 房间 · ${data.kpi.total_groups} 群`}
              icon={UserPlus}
              tone="primary"
            />
            <KpiCard
              label="今日活跃会话"
              value={activeSessions}
              sub={`群组 ${data.kpi.today_active_groups} · 聊天室 ${data.kpi.today_active_rooms}`}
              icon={Layers}
              tone="info"
            />
          </div>

          {/* ===== 行2：趋势与分布 ===== */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
                <TrendingUp size={16} style={{ color: 'var(--color-primary)' }} />
                趋势与分布
              </h2>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              <Panel
                title={`消息量趋势（${range === '7d' ? '近 7 天' : '近 30 天'}）`}
                icon={<TrendingUp size={16} style={{ color: 'var(--color-primary)' }} />}
                extra={rangeToggle}
              >
                {msgsSeries.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    暂无数据
                  </div>
                ) : (
                  <TrendLineChart
                    labels={msgsSeries.map((p) => p.date)}
                    values={msgsSeries.map((p) => p.count)}
                    colorVar="--color-primary"
                    title="消息量"
                  />
                )}
              </Panel>

              <Panel
                title={`用户增长趋势（${range === '7d' ? '近 7 天' : '近 30 天'}）`}
                icon={<Users size={16} style={{ color: 'var(--color-success)' }} />}
                extra={
                  <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    每日新增
                  </span>
                }
              >
                {usersSeries.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    暂无数据
                  </div>
                ) : (
                  <TrendLineChart
                    labels={usersSeries.map((p) => p.date)}
                    values={usersSeries.map((p) => p.count)}
                    colorVar="--color-success"
                    title="新增用户"
                  />
                )}
              </Panel>

              <Panel
                title="消息类型分布"
                icon={<PieChart size={16} style={{ color: 'var(--color-info)' }} />}
                extra={
                  <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                    全量 {typeTotal} 条
                  </span>
                }
              >
                {typeItems.length === 0 ? (
                  <div className="h-[220px] flex items-center justify-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    暂无数据
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row md:items-center gap-3">
                    <div className="w-full md:w-1/2">
                      <TypeDonutChart items={typeItems} />
                    </div>
                    <div className="w-full md:w-1/2 space-y-1.5">
                      {typeItems.map((i) => (
                        <div key={i.label} className="flex items-center justify-between text-xs">
                          <span style={{ color: 'var(--color-text-secondary)' }}>{i.label}</span>
                          <span style={{ color: 'var(--color-text-light)' }}>
                            {i.value}
                            {typeTotal > 0 && (
                              <span className="ml-1" style={{ color: 'var(--color-text-muted)' }}>
                                {((i.value / typeTotal) * 100).toFixed(1)}%
                              </span>
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Panel>
            </div>
          </div>

          {/* ===== 行3：治理与异常 ===== */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
              <ShieldAlert size={16} style={{ color: 'var(--color-warning)' }} />
              治理与异常
            </h2>
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
              <Panel
                title="待审核内容"
                icon={<ClipboardList size={16} style={{ color: 'var(--color-warning)' }} />}
                className="xl:col-span-1"
              >
                <div className="flex flex-wrap gap-2 mb-3">
                  <MiniStat label="表白墙" value={data.gov.pending_review.wall} tone={data.gov.pending_review.wall > 0 ? 'warning' : 'muted'} />
                  <MiniStat label="漂流瓶" value={data.gov.pending_review.bottle} tone={data.gov.pending_review.bottle > 0 ? 'warning' : 'muted'} />
                  <MiniStat label="朋友圈" value={data.gov.pending_review.moments} tone={data.gov.pending_review.moments > 0 ? 'warning' : 'muted'} />
                </div>
                {data.gov.pending_review.items.length === 0 ? (
                  <div className="py-8 flex flex-col items-center gap-2 text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    <Inbox size={20} />
                    暂无待审核内容
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs" style={{ borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ color: 'var(--color-text-light)' }}>
                          <th className="text-left font-medium py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>模块</th>
                          <th className="text-left font-medium py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>作者</th>
                          <th className="text-left font-medium py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>摘要</th>
                          <th className="text-left font-medium py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>时间</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.gov.pending_review.items.map((it) => (
                          <tr key={`${it.module}-${it.id}`} style={{ color: 'var(--color-text)' }}>
                            <td className="py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>
                              <span
                                className="px-1.5 py-0.5 text-[11px]"
                                style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border-light)' }}
                              >
                                {MODULE_LABELS[it.module] ?? it.module}
                              </span>
                            </td>
                            <td className="py-2 px-2" style={{ borderBottom: '1px solid var(--color-divider)' }}>{it.author}</td>
                            <td className="py-2 px-2 max-w-[220px] truncate" style={{ borderBottom: '1px solid var(--color-divider)' }} title={it.summary}>
                              {it.summary}
                            </td>
                            <td className="py-2 px-2 whitespace-nowrap" style={{ borderBottom: '1px solid var(--color-divider)', color: 'var(--color-text-light)' }}>
                              {it.time}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>

              <Panel
                title="举报处理进度"
                icon={<ShieldAlert size={16} style={{ color: 'var(--color-warning)' }} />}
              >
                <div className="flex flex-wrap gap-2">
                  <MiniStat label="未处理举报" value={data.gov.reports.unhandled} tone={data.gov.reports.unhandled > 0 ? 'error' : 'muted'} />
                  <MiniStat label="今日已处理" value={data.gov.reports.handled_today} tone={data.gov.reports.handled_today > 0 ? 'success' : 'muted'} />
                </div>
              </Panel>

              <Panel
                title="封禁 / 限制用户"
                icon={<Ban size={16} style={{ color: 'var(--color-error)' }} />}
              >
                <div className="flex flex-wrap gap-2">
                  <MiniStat label="封禁用户" value={data.gov.banned_users.banned} tone={data.gov.banned_users.banned > 0 ? 'error' : 'muted'} />
                  <MiniStat label="功能受限" value={data.gov.banned_users.restricted} tone={data.gov.banned_users.restricted > 0 ? 'warning' : 'muted'} />
                </div>
              </Panel>
            </div>
          </div>

          {/* ===== 可选：实时活动流 ===== */}
          <div className="space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2" style={{ color: 'var(--color-text-secondary)' }}>
              <Activity size={16} style={{ color: 'var(--color-info)' }} />
              实时活动流
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              <Panel
                title="最近注册用户"
                icon={<UserPlus size={14} style={{ color: 'var(--color-primary)' }} />}
              >
                {data.activity.new_users.length > 0 ? (
                  <ul className="space-y-1.5">
                    {data.activity.new_users.map((u) => (
                      <li key={u.id} className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 min-w-0" style={{ color: 'var(--color-text)' }}>
                          <Users size={12} style={{ color: 'var(--color-text-muted)' }} />
                          <span className="truncate">{u.username}</span>
                        </span>
                        <span style={{ color: 'var(--color-text-muted)' }}>{u.created_fmt}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="py-6 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    暂无记录
                  </div>
                )}
              </Panel>

              <Panel
                title="最近消息"
                icon={<MessageSquare size={14} style={{ color: 'var(--color-success)' }} />}
              >
                {data.activity.recent_msgs.length > 0 ? (
                  <ul className="space-y-1.5">
                    {data.activity.recent_msgs.map((m, i) => (
                      <li key={i} className="flex items-center gap-2 text-xs min-w-0">
                        <span
                          className="px-1.5 py-0.5 text-[10px] flex-shrink-0"
                          style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border-light)' }}
                        >
                          {SOURCE_LABELS[m.source] ?? m.source}
                        </span>
                        <span className="truncate min-w-0" style={{ color: 'var(--color-text-secondary)' }}>
                          {m.sender}：{m.text}
                        </span>
                        <span className="ml-auto flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>
                          {m.time}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="py-6 text-center text-sm" style={{ color: 'var(--color-text-muted)' }}>
                    暂无记录
                  </div>
                )}
              </Panel>

              {/* 管理操作日志：库内无操作日志表（admin_ops_available=false），按 spec 省略该子面板 */}
              {data.activity.admin_ops_available && data.activity.admin_ops.length > 0 && (
                <Panel
                  title="管理操作日志"
                  icon={<ScrollText size={14} style={{ color: 'var(--color-info)' }} />}
                >
                  <ul className="space-y-1.5">
                    {data.activity.admin_ops.map((op, i) => (
                      <li key={i} className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                        {JSON.stringify(op)}
                      </li>
                    ))}
                  </ul>
                </Panel>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
