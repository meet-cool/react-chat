// 三个信息弹窗：快捷键与使用帮助 / 界面运行诊断 / 站点公告（侧栏功能菜单入口）
import { useEffect, useState, type ReactNode } from 'react';
import { X, RefreshCw } from 'lucide-react';
import { useApp } from '../../lib/AppContext';
import { pingApi } from './aiNet';
import { localStorageBytes } from './localAi';
import type { DiagRow } from './types';
import pkg from '../../../package.json';

function Shell({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3" style={{ background: 'rgba(0,0,0,0.5)' }} onClick={onClose}>
      <div className="w-full max-w-md max-h-[85vh] overflow-y-auto shadow-lg"
        style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)' }}
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b sticky top-0" style={{ background: 'var(--color-card)', borderColor: 'var(--color-divider)' }}>
          <div>
            <div className="font-semibold text-sm" style={{ color: 'var(--color-text)' }}>{title}</div>
            {sub && <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{sub}</div>}
          </div>
          <button className="p-1.5" style={{ color: 'var(--color-text-muted)' }} onClick={onClose}><X size={18} /></button>
        </div>
        <div className="p-4">{children}</div>
      </div>
    </div>
  );
}

/** 快捷键与使用帮助（新帮助弹窗） */
export function HelpModal({ onClose }: { onClose: () => void }) {
  const rows: [string, string][] = [
    ['Enter / 发送', '发送当前输入内容'],
    ['Shift + Enter', '输入框内换行'],
    ['＋（新建）', '开始一个新对话，首条消息后自动保存并生成标题'],
    ['🔍 搜索', '按会话标题（游客含首条消息）过滤历史列表'],
    ['置顶 / 归档', '会话行内按钮；归档会话从「正常」计数移入「归档」'],
    ['👍 / 👎', '对 AI 回答点赞/点踩，再点一次可取消；仪表盘「回答反馈」只统计已评价的'],
    ['模式条', '⚡快迭 / 🏔专业 / 🧠深度思考 / ✨优化 四种调用预设；▾ 展开快捷提示与自定义提示词'],
    ['☰', '展开 / 收起对话历史侧栏（移动端为抽屉）'],
  ];
  return (
    <Shell title="快捷键与使用帮助" sub="输入与常用操作说明" onClose={onClose}>
      <div className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-start gap-2 py-1">
            <span className="px-1.5 py-0.5 text-xs flex-shrink-0"
              style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border)', borderRadius: '3px', color: 'var(--color-text)', minWidth: 110 }}>
              {k}
            </span>
            <span className="text-xs leading-5" style={{ color: 'var(--color-text-secondary)' }}>{v}</span>
          </div>
        ))}
      </div>
    </Shell>
  );
}

/** 界面运行诊断（API 可达性 / 主题 / 本地存储占用 / 程序版本 / 登录态） */
export function DiagModal({ onClose, isGuest }: { onClose: () => void; isGuest: boolean }) {
  const { theme } = useApp();
  const [rows, setRows] = useState<DiagRow[]>([]);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ping = await pingApi();
      if (!alive) return;
      setRows([
        { key: 'api', label: '后端 API', value: `${getBase()} ${ping.ok ? '可达' : '不可达'}（${ping.detail}）`, ok: ping.ok },
        { key: 'theme', label: '当前主题', value: themeLabel(theme) },
        { key: 'storage', label: '本地存储占用', value: `${localStorageBytes()} 字符（arcle_* 键合计）` },
        { key: 'auth', label: '登录态', value: isGuest ? '游客（会话仅存本机）' : '已登录（会话云端同步）' },
        { key: 'version', label: '程序版本', value: `v${pkg.version}` },
      ]);
      setBusy(false);
    })();
    return () => { alive = false; };
  }, [isGuest, theme]);

  return (
    <Shell title="界面运行诊断" sub={`v${pkg.version}`} onClose={onClose}>
      <div className="space-y-1.5">
        {busy ? (
          <div className="text-xs py-4 text-center" style={{ color: 'var(--color-text-muted)' }}>检测中…</div>
        ) : rows.map((r) => (
          <div key={r.key} className="flex items-center gap-2 py-1">
            <span className="w-24 flex-shrink-0 text-xs" style={{ color: 'var(--color-text-muted)' }}>{r.label}</span>
            <span className="text-xs truncate flex-1" style={{
              color: r.ok === false ? 'var(--color-error)' : r.ok ? 'var(--color-success)' : 'var(--color-text)',
            }} title={r.value}>{r.value}</span>
          </div>
        ))}
      </div>
      <button className="mt-3 flex items-center gap-1.5 text-xs px-2 py-1 hover:bg-[var(--color-hover-bg)] transition-colors"
        style={{ color: 'var(--color-text-muted)' }}
        onClick={() => { setBusy(true); setRows([]); setTimeout(() => {
          void pingApi().then((ping) => {
            setRows([
              { key: 'api', label: '后端 API', value: `${getBase()} ${ping.ok ? '可达' : '不可达'}（${ping.detail}）`, ok: ping.ok },
              { key: 'theme', label: '当前主题', value: themeLabel(theme) },
              { key: 'storage', label: '本地存储占用', value: `${localStorageBytes()} 字符（arcle_* 键合计）` },
              { key: 'auth', label: '登录态', value: isGuest ? '游客（会话仅存本机）' : '已登录（会话云端同步）' },
              { key: 'version', label: '程序版本', value: `v${pkg.version}` },
            ]);
            setBusy(false);
          });
        }, 0); }}>
        <RefreshCw size={11} /> 重新检测
      </button>
    </Shell>
  );
}

function getBase(): string {
  try {
    return localStorage.getItem('arcle_api_base') || (import.meta.env.VITE_API_BASE_URL as string) || 'hug.met.cc.cd';
  } catch {
    return '(默认)';
  }
}

const themeLabel = (t: string): string =>
  ({ light: '浅色模式', dark: '深色模式', high1: '高对比度 1（黑白）', high2: '高对比度 2（暗黑）' } as Record<string, string>)[t] ?? t;

/** 站点公告（GET /chat/notice，system_config.site_notice） */
export function NoticeModal({ onClose }: { onClose: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    void pingApi().catch(() => {});
    import('./aiNet').then(({ fetchNotice }) => {
      fetchNotice()
        .then((s) => { if (alive) setText(s); })
        .catch((e: unknown) => { if (alive) setErr(e instanceof Error ? e.message : '获取失败'); });
    });
    return () => { alive = false; };
  }, []);
  return (
    <Shell title="站点公告" sub="管理员可在后台「系统设置」中维护" onClose={onClose}>
      <div className="min-h-20 text-sm leading-6 whitespace-pre-wrap" style={{ color: 'var(--color-text)' }}>
        {text === null ? <span style={{ color: 'var(--color-text-muted)' }}>加载中…</span>
          : err ? <span style={{ color: 'var(--color-error)' }}>{err}</span>
          : text ? text
          : <span style={{ color: 'var(--color-text-muted)' }}>暂无公告</span>}
      </div>
    </Shell>
  );
}
