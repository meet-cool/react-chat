import { useCallback, useEffect, useState } from 'react';
import {
  Bug,
  RefreshCw,
  Eye,
  CheckCircle2,
  RotateCcw,
  ListFilter,
} from 'lucide-react';
import { adminApi, GovFeedbackItem } from '../../lib/api';
import { useApp } from '../../lib/AppContext';
import { PaginationBar } from '../../components/admin/PaginationBar';
import { ModalShell } from './AdminUsersPage';

/** 类型筛选：all | bug | feature | user_report */
type FbType = 'all' | 'bug' | 'feature' | 'user_report';
/** 状态筛选：all | open | resolved | ignored */
type FbStatus = 'all' | 'open' | 'resolved' | 'ignored';

const TYPE_OPTIONS: { v: FbType; label: string }[] = [
  { v: 'all', label: '全部' },
  { v: 'bug', label: 'Bug反馈' },
  { v: 'feature', label: '功能建议' },
  { v: 'user_report', label: '用户举报' },
];

const STATUS_OPTIONS: { v: FbStatus; label: string }[] = [
  { v: 'all', label: '全部' },
  { v: 'open', label: '待处理' },
  { v: 'resolved', label: '已解决' },
  { v: 'ignored', label: '已忽略' },
];

export function AdminFeedbackPage() {
  const { addToast, confirm } = useApp();
  const [type, setType] = useState<FbType>('all');
  const [status, setStatus] = useState<FbStatus>('all');
  const [page, setPage] = useState(1);
  const [perPage] = useState(20);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<GovFeedbackItem[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);

  const [detail, setDetail] = useState<GovFeedbackItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminApi.govFeedbacks({
        type: type === 'all' ? undefined : type,
        status: status === 'all' ? undefined : status,
        page,
        per_page: perPage,
      });
      setItems(r.items);
      setTotal(r.pagination.total);
      setLastPage(r.pagination.last_page);
    } catch (err) {
      addToast(err instanceof Error ? err.message : '加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast, type, status, page, perPage]);

  useEffect(() => {
    load();
  }, [load]);

  const markStatus = async (item: GovFeedbackItem, target: 'resolved' | 'open') => {
    if (target === 'open') {
      const ok = await confirm(`确认重开反馈 #${item.id}？重开后状态回到待处理。`);
      if (!ok) return;
    }
    try {
      await adminApi.setGovFeedbackStatus(item.id, { status: target });
      addToast(target === 'resolved' ? '已标记解决' : '已重开', 'success');
      load();
    } catch (err) {
      addToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-lg md:text-xl font-bold flex items-center gap-2"
            style={{ color: 'var(--color-text)' }}
          >
            <Bug size={20} style={{ color: 'var(--color-primary)' }} /> Bug反馈
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-light)' }}>
            查看用户提交的综合反馈（Bug / 功能建议 / 用户举报），标记解决或重开
          </p>
        </div>
        <button onClick={load} disabled={loading} className="btn btn-sm">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> 刷新
        </button>
      </div>

      {/* 类型 + 状态筛选（窄屏纵向堆叠） */}
      <div
        className="flex flex-col gap-2 p-3 flex-wrap md:flex-row md:items-center"
        style={{
          background: 'var(--color-card)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <ListFilter size={13} style={{ color: 'var(--color-text-light)' }} />
          {TYPE_OPTIONS.map((o) => (
            <FilterBtn key={o.v} label={o.label} active={type === o.v}
              onClick={() => { setType(o.v); setPage(1); }} />
          ))}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {STATUS_OPTIONS.map((o) => (
            <FilterBtn key={o.v} label={o.label} active={status === o.v}
              onClick={() => { setStatus(o.v); setPage(1); }} />
          ))}
        </div>
      </div>

      <div
        className="overflow-auto"
        style={{
          background: 'var(--color-card)',
          border: '1px solid var(--color-border)',
        }}
      >
        <table className="w-full text-sm">
          <thead>
            <tr
              style={{
                background: 'var(--color-card-alt)',
                borderBottom: '1px solid var(--color-divider)',
                color: 'var(--color-text-secondary)',
              }}
            >
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">ID</th>
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">提交人</th>
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">类型</th>
              <th className="text-left font-medium px-3 py-2">内容摘要</th>
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">提交时间</th>
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">状态</th>
              <th className="text-right font-medium px-3 py-2 whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={7} className="text-center py-10" style={{ color: 'var(--color-text-muted)' }}>
                  加载中…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="text-center py-10" style={{ color: 'var(--color-text-muted)' }}>
                  暂无反馈记录
                </td>
              </tr>
            ) : (
              items.map((f) => {
                const summary = f.reason || f.detail || '（无内容）';
                return (
                  <tr
                    key={f.id}
                    style={{ borderTop: '1px solid var(--color-divider)', color: 'var(--color-text)' }}
                  >
                    <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: 'var(--color-text-light)' }}>
                      #{f.id}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div className="font-medium">{f.reporter_username}</div>
                      <div className="text-[11px]" style={{ color: 'var(--color-text-light)' }}>
                        UID {f.reporter_id}
                      </div>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <TypeBadge type={f.type} label={f.type_label} />
                      {f.target_username && (
                        <div className="text-[11px]" style={{ color: 'var(--color-text-light)' }}>
                          对象 {f.target_username}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      <div className="truncate max-w-[360px] text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                        {summary}
                      </div>
                      {f.evidence && f.evidence.length > 0 && (
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-light)' }}>
                          附证据 {f.evidence.length} 项
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: 'var(--color-text-light)' }}>
                      {f.create_time_fmt}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">
                      <FbStatusBadge status={f.status} label={f.status_label} />
                      {f.handle_note && (
                        <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-light)' }}>
                          {f.handle_note}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button className="btn btn-sm" title="查看详情" onClick={() => setDetail(f)}>
                          <Eye size={13} />
                        </button>
                        {f.status === 0 ? (
                          <button className="btn btn-sm" title="标记解决" onClick={() => markStatus(f, 'resolved')}>
                            <CheckCircle2 size={13} /> 解决
                          </button>
                        ) : (
                          <button className="btn btn-sm" title="重开" onClick={() => markStatus(f, 'open')}>
                            <RotateCcw size={13} /> 重开
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        current={page}
        last={lastPage}
        total={total}
        perPage={perPage}
        onChange={setPage}
      />

      {detail && (
        <DetailModal item={detail} onClose={() => setDetail(null)} />
      )}
    </div>
  );
}

function FilterBtn({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="btn btn-sm"
      style={
        active
          ? {
              background: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              borderColor: 'var(--color-primary)',
            }
          : { borderStyle: 'dashed' }
      }
    >
      {label}
    </button>
  );
}

function TypeBadge({ type, label }: { type: string; label: string }) {
  const palette =
    type === 'bug'
      ? { bg: 'var(--color-error-bg)', color: 'var(--color-error)', border: 'var(--color-error-light)' }
      : type === 'feature'
        ? { bg: 'var(--color-info-bg)', color: 'var(--color-info)', border: 'var(--color-info-light)' }
        : { bg: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: 'var(--color-warning-light)' };
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 text-[11px]"
      style={{
        background: palette.bg,
        color: palette.color,
        border: `1px solid ${palette.border}`,
      }}
    >
      {label}
    </span>
  );
}

function FbStatusBadge({ status, label }: { status: number; label: string }) {
  const palette =
    status === 0
      ? { bg: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: 'var(--color-warning-light)' }
      : status === 1
        ? { bg: 'var(--color-success-bg)', color: 'var(--color-success)', border: 'var(--color-success-light)' }
        : { bg: 'var(--color-card-alt)', color: 'var(--color-text-light)', border: 'var(--color-border-light)' };
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 text-[11px]"
      style={{
        background: palette.bg,
        color: palette.color,
        border: `1px solid ${palette.border}`,
      }}
    >
      {label}
    </span>
  );
}

function DetailModal({ item, onClose }: { item: GovFeedbackItem; onClose: () => void }) {
  return (
    <ModalShell title={`反馈详情 · #${item.id}`} onClose={onClose}>
      <div className="space-y-3 text-sm">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="font-medium">{item.reporter_username}（UID {item.reporter_id}）</div>
            <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
              提交于 {item.create_time_fmt}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TypeBadge type={item.type} label={item.type_label} />
            <FbStatusBadge status={item.status} label={item.status_label} />
          </div>
        </div>

        {item.target_username && (
          <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
            涉及用户：{item.target_username}（UID {item.target_user_id}）
            {item.context_type ? ` · 上下文 ${item.context_type} #${item.context_id}` : ''}
          </div>
        )}

        <div
          className="p-3 text-sm whitespace-pre-wrap break-all max-h-56 overflow-auto"
          style={{
            background: 'var(--color-card-alt)',
            border: '1px solid var(--color-border-light)',
            color: 'var(--color-text)',
          }}
        >
          {item.reason || item.detail || '（无内容）'}
        </div>

        {item.detail && item.reason && (
          <div
            className="p-3 text-sm whitespace-pre-wrap break-all max-h-40 overflow-auto"
            style={{
              background: 'var(--color-card-alt)',
              border: '1px solid var(--color-border-light)',
              color: 'var(--color-text-secondary)',
            }}
          >
            {item.detail}
          </div>
        )}

        {item.evidence && item.evidence.length > 0 && (
          <div>
            <div className="text-xs font-medium mb-1" style={{ color: 'var(--color-text-light)' }}>
              证据上下文（{item.evidence.length}）
            </div>
            <div
              className="p-2 text-xs whitespace-pre-wrap break-all max-h-40 overflow-auto"
              style={{
                background: 'var(--color-card-alt)',
                border: '1px solid var(--color-border-light)',
                color: 'var(--color-text-secondary)',
              }}
            >
              {item.evidence.map((e, i) => (
                <div key={i} className="mb-1">
                  {Object.entries(e)
                    .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
                    .join(' · ')}
                </div>
              ))}
            </div>
          </div>
        )}

        {item.handle_note && (
          <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
            处理备注：{item.handle_note}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
