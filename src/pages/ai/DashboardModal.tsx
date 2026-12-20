// 用户仪表盘弹窗（截图 2/3 全量布局）：游客=本地 localStorage 统计 + 登录/注册 CTA；
// 登录=后端 ai/dashboard 031 扩展字段。柱图用 div 条形，颜色全部读 CSS 变量。
import { X, LogIn, MessageSquare } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { AiDashboard } from './types';
import { localKpi } from './localAi';

export function DashboardModal({ onClose, isGuest, dashboard, onOpenChat }: {
  onClose: () => void;
  isGuest: boolean;
  dashboard: AiDashboard | null;
  onOpenChat: (id: number) => void;
}) {
  const navigate = useNavigate();
  const local = localKpi();

  // ---- 双轨 KPI 合并（游客走本地口径，登录走后端口径）----
  const kpi = isGuest
    ? { api_calls: local.api_calls, est_calls: local.est_calls, total_tokens: local.total_tokens, avg_tokens: local.avg_tokens, conv_active: local.conv_active, conv_archived: local.conv_archived, msg_user: local.msg_user, msg_ai: local.msg_ai, fb_up: local.fb_up, fb_down: local.fb_down }
    : dashboard?.kpi ?? null;
  const last7d = isGuest
    ? Array.from({ length: 7 }, (_, i) => {
        const d = Date.now() - (6 - i) * 86400000;
        const day = new Date(d);
        return { date: `${day.getMonth() + 1}/${day.getDate()}`, total: 0 };
      })
    : (dashboard?.last7d && dashboard.last7d.length === 7
      ? dashboard.last7d
      : Array.from({ length: 7 }, (_, i) => {
          const d = new Date(Date.now() - (6 - i) * 86400000);
          return { date: `${d.getMonth() + 1}/${d.getDate()}`, total: 0 };
        }));
  const quota = isGuest
    ? { limit: 0, remaining: null as number | null }
    : dashboard?.quota ?? { limit: 0, remaining: null };
  const mix = isGuest
    ? { input: Math.floor(local.total_tokens / 2), output: local.total_tokens - Math.floor(local.total_tokens / 2), avg_msg: local.avg_tokens, avg_conv: 0 }
    : dashboard?.token_mix ?? { input: 0, output: 0, avg_msg: 0, avg_conv: 0 };
  const todayCalls = isGuest ? 0 : (dashboard?.today_calls ?? 0);
  const monthCalls = isGuest ? 0 : (dashboard?.month_calls ?? dashboard?.total_calls ?? 0);

  const max7 = Math.max(1, ...last7d.map((d) => d.total));
  const inputPct = mix.input + mix.output > 0 ? Math.round((mix.input / (mix.input + mix.output)) * 100) : 0;
  const fmtB = (n: number) => (n >= 1024 ? `${(n / 1024).toFixed(1)} KB` : `${n} B`);
  const ts = (t: number | null) => (t ? new Date(t * 1000).toLocaleString('zh-CN') : '-');

  const kpis: { label: string; value: string; sub: string }[] = kpi
    ? [
        { label: 'AI 调用次数', value: `${kpi.api_calls + kpi.est_calls} 次`, sub: `API ${kpi.api_calls} 次 · 估算 ${kpi.est_calls} 次` },
        { label: '总 Token', value: String(kpi.total_tokens), sub: `平均每次 ${kpi.avg_tokens}` },
        { label: '会话数量', value: String(kpi.conv_active + kpi.conv_archived), sub: `正常 ${kpi.conv_active} · 归档 ${kpi.conv_archived}` },
        { label: '消息数量', value: String(kpi.msg_user + kpi.msg_ai), sub: `用户 ${kpi.msg_user} · AI ${kpi.msg_ai}` },
        { label: '回答反馈', value: `👍 ${kpi.fb_up}  👎 ${kpi.fb_down}`, sub: '仅统计已评价的 AI 回答' },
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-lg"
        style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* 头部 */}
        <div className="flex items-center justify-between px-4 py-3 border-b sticky top-0" style={{ background: 'var(--color-card)', borderColor: 'var(--color-divider)' }}>
          <div>
            <div className="font-semibold text-sm" style={{ color: 'var(--color-text)' }}>用户仪表盘</div>
            <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {isGuest ? '本设备游客 · 用量与会话概览' : '账号用量与会话概览'}
            </div>
          </div>
          <button className="p-1.5" style={{ color: 'var(--color-text-muted)' }} onClick={onClose}><X size={18} /></button>
        </div>

        <div className="p-4 space-y-4">
          {/* 游客卡 */}
          {isGuest && (
            <div className="flex items-center justify-between gap-3 p-3"
              style={{ background: 'var(--color-primary-light)', border: '1px solid var(--color-primary)' }}>
              <div className="text-xs leading-5" style={{ color: 'var(--color-text-secondary)' }}>
                <div className="font-medium text-sm" style={{ color: 'var(--color-text)' }}>当前为游客模式</div>
                用量仅属于本设备，注册后可迁移并跨设备访问。
              </div>
              <button
                className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium flex-shrink-0 transition-all duration-150 active:scale-95"
                style={{ background: 'var(--color-primary)', color: '#fff' }}
                onClick={() => { onClose(); navigate('/login'); }}
              >
                <LogIn size={13} /> 登录/注册
              </button>
            </div>
          )}

          {/* 5 KPI 卡 */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {kpis.map((k) => (
              <div key={k.label} className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
                <div className="text-xs mb-1" style={{ color: 'var(--color-text-muted)' }}>{k.label}</div>
                <div className="text-lg font-semibold" style={{ color: 'var(--color-text)' }}>{k.value}</div>
                <div className="text-xs mt-0.5" style={{ color: 'var(--color-text-muted)' }}>{k.sub}</div>
              </div>
            ))}
          </div>

          {/* 今日剩余额度 */}
          <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
            <div className="text-xs mb-1" style={{ color: 'var(--color-text-muted)' }}>今日剩余额度</div>
            <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>
              {quota.limit > 0
                ? <>{quota.remaining} 次（已用 {todayCalls}/{quota.limit}）</>
                : <>不限<span className="text-xs font-normal ml-2" style={{ color: 'var(--color-text-muted)' }}>（当前未设置每日用量上限）</span></>}
            </div>
          </div>

          {/* 最近 7 日用量柱图 */}
          <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
            <div className="flex items-baseline justify-between mb-2">
              <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>最近 7 日用量</div>
              <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>柱图按每日 Token 量计算</div>
            </div>
            <div className="flex items-end gap-1.5 h-24 mb-2">
              {last7d.map((d, i) => (
                <div key={i} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                  <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>{d.total || ''}</span>
                  <div className="w-full flex items-end h-14" style={{ background: 'var(--color-progress-bg, var(--color-card))' }}>
                    <div
                      className="w-full transition-transform duration-200"
                      title={`${d.date}：${d.total} tokens`}
                      style={{
                        height: `${Math.max(4, Math.round((d.total / max7) * 100))}%`,
                        background: 'var(--color-primary)',
                        opacity: i === 6 ? 1 : 0.75,
                      }}
                    />
                  </div>
                  <span className="text-[10px] truncate w-full text-center" style={{ color: 'var(--color-text-muted)' }}>{d.date}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {[
                { label: '今日', v: todayCalls },
                { label: '近7天', v: isGuest ? 0 : (dashboard?.last7d_calls ?? 0) },
                { label: '本月', v: monthCalls },
              ].map((c) => (
                <div key={c.label} className="text-center py-1.5" style={{ border: '1px solid var(--color-divider)' }}>
                  <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{c.label}</div>
                  <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>{c.v} 次</div>
                </div>
              ))}
            </div>
          </div>

          {/* Token 构成 */}
          <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
            <div className="flex items-baseline justify-between mb-2">
              <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>Token 构成</div>
              <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>输入与输出 Token 占比</div>
            </div>
            <div className="h-2 w-full mb-2 overflow-hidden" style={{ background: 'var(--color-progress-bg, var(--color-card))' }}>
              <div className="h-full flex">
                <div style={{ width: `${inputPct}%`, background: 'var(--color-primary)' }} />
                <div style={{ width: `${100 - inputPct}%`, background: 'var(--color-success)' }} />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="py-1.5" style={{ border: '1px solid var(--color-divider)' }}>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>输入 Token</div>
                <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>{mix.input}</div>
              </div>
              <div className="py-1.5" style={{ border: '1px solid var(--color-divider)' }}>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>输出 Token</div>
                <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>{mix.output}</div>
              </div>
              <div className="py-1.5" style={{ border: '1px solid var(--color-divider)' }}>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>平均消息/会话</div>
                <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>{mix.avg_msg} / {mix.avg_conv}</div>
              </div>
            </div>
          </div>

          {/* TXT 存储占用 */}
          <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
            <div className="text-sm font-medium mb-1" style={{ color: 'var(--color-text)' }}>TXT 存储占用</div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div><span style={{ color: 'var(--color-text-muted)' }}>占用 </span><span style={{ color: 'var(--color-text)' }}>{fmtB(local.storage_bytes)}</span></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>首次使用 </span><span style={{ color: 'var(--color-text)' }}>{ts(isGuest ? local.first_use : null)}</span></div>
              <div><span style={{ color: 'var(--color-text-muted)' }}>最近使用 </span><span style={{ color: 'var(--color-text)' }}>{ts(isGuest ? local.last_use : null)}</span></div>
            </div>
          </div>

          {/* 最近会话 */}
          <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
            <div className="flex items-baseline justify-between mb-1">
              <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>最近会话</div>
              <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>点击可直接返回该会话</div>
            </div>
            {!isGuest && dashboard && dashboard.recent && dashboard.recent.length > 0 ? (
              <div className="space-y-0.5 max-h-44 overflow-y-auto">
                {dashboard.recent.map((c) => (
                  <button
                    key={c.id}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-left text-xs hover:bg-[var(--color-hover-bg)] transition-colors"
                    style={{ color: 'var(--color-text)' }}
                    onClick={() => { onClose(); onOpenChat(c.id); }}
                  >
                    <MessageSquare size={12} style={{ color: 'var(--color-text-muted)' }} />
                    <span className="flex-1 truncate">{c.title || '未命名对话'}</span>
                    {c.status === 1 && <span style={{ color: 'var(--color-text-muted)' }}>已归档</span>}
                    <span style={{ color: 'var(--color-text-muted)' }}>{new Date(c.updated_at * 1000).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-xs py-2 text-center" style={{ color: 'var(--color-text-muted)' }}>暂无最近会话</div>
            )}
          </div>

          {/* 账号与运行信息 */}
          {!isGuest && dashboard?.account && (
            <div className="p-3" style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}>
              <div className="flex items-baseline justify-between mb-2">
                <div className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>账号与运行信息</div>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>仅向当前用户展示</div>
              </div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {([
                  ['身份', dashboard.account.identity],
                  ['用户 ID', String(dashboard.account.uid)],
                  ['当前 IP', dashboard.account.ip || '-'],
                  ['模型', dashboard.account.model || '-'],
                  ['系统提示词', `已加载 · ${dashboard.account.sys_prompt_kb} kB`],
                  ['长期记忆', dashboard.account.memory ? `记忆已加载 · ${dashboard.account.memory}` : '未启用'],
                  ['程序版本', dashboard.account.version],
                ] as [string, string][]).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2 py-0.5">
                    <span className="w-16 flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>{k}</span>
                    <span className="truncate" style={{ color: 'var(--color-text)' }} title={v}>{v}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
