import { useCallback, useEffect, useState } from 'react';
import {
  Shield,
  RefreshCw,
  MessageCircle,
  Heart,
  CheckCircle2,
  XCircle,
  Eye,
  ClipboardList,
} from 'lucide-react';
import { adminApi, GovReportItem } from '../../lib/api';
import { useApp } from '../../lib/AppContext';
import { PaginationBar } from '../../components/admin/PaginationBar';
import { ModalShell } from './AdminUsersPage';

type GovType = 'message' | 'confession';
/** 状态筛选值：'0'=待处理 '1'=已处理 '2'=已驳回 'all'=全部 */
type GovStatus = '0' | '1' | '2' | 'all';

const STATUS_OPTIONS: { v: GovStatus; label: string }[] = [
  { v: '0', label: '待处理' },
  { v: '1', label: '已处理' },
  { v: '2', label: '已驳回' },
  { v: 'all', label: '全部' },
];

export function AdminReportsPage() {
  const { addToast, confirm } = useApp();
  const [type, setType] = useState<GovType>('message');
  const [status, setStatus] = useState<GovStatus>('0');
  const [page, setPage] = useState(1);
  const [perPage] = useState(20);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<GovReportItem[]>([]);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);

  const [viewing, setViewing] = useState<GovReportItem | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminApi.govReports({ type, status, page, per_page: perPage });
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

  const switchType = (t: GovType) => {
    setType(t);
    setPage(1);
  };

  const switchStatus = (s: GovStatus) => {
    setStatus(s);
    setPage(1);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-lg md:text-xl font-bold flex items-center gap-2"
            style={{ color: 'var(--color-text)' }}
          >
            <Shield size={20} style={{ color: 'var(--color-primary)' }} /> 举报审批
          </h1>
          <p className="text-xs mt-1" style={{ color: 'var(--color-text-light)' }}>
            处理消息与表白墙举报：通过=处置目标内容并回写，驳回=仅标记不处置
          </p>
        </div>
        <button onClick={load} disabled={loading} className="btn btn-sm">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> 刷新
        </button>
      </div>

      {/* 举报类型 + 状态筛选（窄屏纵向堆叠） */}
      <div className="flex flex-col md:flex-row md:items-center gap-2 p-3 flex-wrap"
        style={{
          background: 'var(--color-card)',
          border: '1px solid var(--color-border)',
        }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <TypeTab label="消息举报" icon={MessageCircle} active={type === 'message'} onClick={() => switchType('message')} />
          <TypeTab label="表白墙举报" icon={Heart} active={type === 'confession'} onClick={() => switchType('confession')} />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {STATUS_OPTIONS.map((o) => (
            <FilterBtn
              key={o.v}
              label={o.label}
              active={status === o.v}
              onClick={() => switchStatus(o.v)}
            />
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
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">举报时间</th>
              <th className="text-left font-medium px-3 py-2 whitespace-nowrap">举报人</th>
              <th className="text-left font-medium px-3 py-2">目标内容</th>
              <th className="text-left font-medium px-3 py-2">原因</th>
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
                  暂无举报记录
                </td>
              </tr>
            ) : (
              items.map((r) => (
                <tr
                  key={`${type}-${r.id}`}
                  style={{ borderTop: '1px solid var(--color-divider)', color: 'var(--color-text)' }}
                >
                  <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: 'var(--color-text-light)' }}>
                    #{r.id}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-xs" style={{ color: 'var(--color-text-light)' }}>
                    {r.create_time_fmt}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <div className="font-medium">{r.reporter_username}</div>
                    <div className="text-[11px]" style={{ color: 'var(--color-text-light)' }}>
                      UID {type === 'message' ? r.reporter_id : r.user_id}
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="truncate max-w-[320px] text-sm" style={{ color: 'var(--color-text-secondary)' }}>
                      {type === 'message'
                        ? `${r.scope === 'private' ? '私聊' : '房间'}消息 #${r.target_id}：${r.target_content_short ?? '（消息已删除）'}`
                        : `表白 #${r.confession_id}：${r.target_content ?? '（帖子不存在）'}`}
                    </div>
                    {type === 'confession' && (
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-light)' }}>
                        帖子状态：{r.target_status_label ?? '-'}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <div className="truncate max-w-[240px] text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                      {r.reason_short || r.reason}
                    </div>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <StatusBadge status={r.status} label={r.status_label} />
                    {r.handler_username && (
                      <div className="text-[11px] mt-0.5" style={{ color: 'var(--color-text-light)' }}>
                        {r.handler_username} · {r.handle_time_fmt}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-right">
                    {r.status === 0 ? (
                      <button className="btn btn-sm" onClick={() => setViewing(r)}>
                        <ClipboardList size={13} /> 处理
                      </button>
                    ) : (
                      <button className="btn btn-sm" title="查看详情" onClick={() => setViewing(r)}>
                        <Eye size={13} />
                      </button>
                    )}
                  </td>
                </tr>
              ))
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

      {viewing && (
        <HandleReportModal
          type={type}
          report={viewing}
          onClose={() => setViewing(null)}
          onHandled={() => {
            setViewing(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function TypeTab({
  label,
  active,
  onClick,
  icon: Icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: typeof MessageCircle;
}) {
  return (
    <button
      onClick={onClick}
      className="btn btn-sm"
      style={
        active
          ? {
              background: 'var(--color-primary)',
              color: '#FFF',
              borderColor: 'var(--color-primary)',
            }
          : undefined
      }
    >
      <Icon size={13} /> {label}
    </button>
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

function StatusBadge({ status, label }: { status: number; label: string }) {
  const palette =
    status === 0
      ? { bg: 'var(--color-warning-bg)', color: 'var(--color-warning)', border: 'var(--color-warning-light)' }
      : status === 1
        ? { bg: 'var(--color-success-bg)', color: 'var(--color-success)', border: 'var(--color-success-light)' }
        : { bg: 'var(--color-error-bg)', color: 'var(--color-error)', border: 'var(--color-error-light)' };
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

function HandleReportModal({
  type,
  report,
  onClose,
  onHandled,
}: {
  type: GovType;
  report: GovReportItem;
  onClose: () => void;
  onHandled: () => void;
}) {
  const { addToast, confirm } = useApp();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const readonly = report.status !== 0;

  const submit = async (action: 'approve' | 'reject') => {
    if (action === 'approve') {
      const ok = await confirm(
        type === 'message'
          ? '确认该举报成立？目标消息将被隐藏（与撤回同口径，内容清空）。'
          : '确认该举报成立？被举报表白将被删除（软删除，不再对外可见）。',
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      await adminApi.handleGovReport(type, report.id, { action, note });
      addToast(action === 'approve' ? '举报已处理' : '举报已驳回', 'success');
      onHandled();
    } catch (err) {
      addToast(err instanceof Error ? err.message : '处理失败', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      title={`举报 #${report.id} · ${type === 'message' ? '消息举报' : '表白墙举报'}`}
      onClose={onClose}
    >
      <div className="space-y-3">
        <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
          举报人 {report.reporter_username}（UID {type === 'message' ? report.reporter_id : report.user_id}） · {report.create_time_fmt}
        </div>
        <div
          className="p-3 text-sm whitespace-pre-wrap break-all max-h-48 overflow-auto"
          style={{
            background: 'var(--color-card-alt)',
            border: '1px solid var(--color-border-light)',
            color: 'var(--color-text)',
          }}
        >
          {type === 'message' ? (report.target_content_short ?? '（消息已删除）') : (report.target_content || '（帖子不存在）')}
        </div>
        <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          <span style={{ color: 'var(--color-text-light)' }}>举报原因：</span>
          {report.reason}
        </div>

        {!readonly && (
          <>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={255}
              rows={2}
              placeholder="处理备注（可选，≤255字）"
              className="w-full p-2.5 text-sm"
              style={{
                border: '1px solid var(--color-border)',
                background: 'var(--color-card)',
                color: 'var(--color-text)',
                resize: 'vertical',
              }}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                className="btn"
                disabled={busy}
                style={{ color: 'var(--color-error)', borderColor: 'var(--color-error)' }}
                onClick={() => submit('reject')}
              >
                <XCircle size={14} /> {busy ? '处理中…' : '驳回举报'}
              </button>
              <button className="btn btn-primary" disabled={busy} onClick={() => submit('approve')}>
                <CheckCircle2 size={14} /> {busy ? '处理中…' : '确认成立'}
              </button>
            </div>
          </>
        )}

        {readonly && (
          <div className="text-xs" style={{ color: 'var(--color-text-light)' }}>
            由 {report.handler_username ?? '-'} 于 {report.handle_time_fmt} {report.status === 1 ? '处理' : '驳回'}
            {report.handle_note ? ` · 备注：${report.handle_note}` : ''}
          </div>
        )}
      </div>
    </ModalShell>
  );
}
