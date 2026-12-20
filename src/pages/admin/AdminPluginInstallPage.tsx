import { useState } from 'react';
import { Plug, FolderOpen } from 'lucide-react';
import { useApp } from '../../lib/AppContext';
import { pluginApi } from '../../lib/api';

/**
 * 管理员「从本地文件安装插件」独立入口（中档降级版）。
 *
 * 用法：管理员手动把 plugin.json 放到 app/plugin/<slug>/ 后，
 * 在此页点「扫描并安装未注册插件」，后端读该文件注册到 plugins 表。
 *
 * 后端路由 + 控制器方法尚未部署（由 agent-6 / lead 后续负责），
 * 点击后若返回 404，本组件显示「安装功能尚未部署」提示。
 *
 * 本组件为独立路由页，不改动 AdminPluginsPage.tsx 本体。
 */
export function AdminPluginInstallPage() {
  const { addToast } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function handleScanInstall() {
    setBusy(true);
    setResult(null);
    try {
      const data = await pluginApi.installFromLocal();
      const installed = data?.installed || [];
      const skipped = data?.skipped || [];
      const msg =
        installed.length > 0
          ? `已安装 ${installed.length} 个小程序：${installed.join('、')}` +
            (skipped.length > 0 ? `；跳过 ${skipped.length} 个（${skipped.join('、')}）` : '')
          : '未发现新的未注册小程序';
      setResult(msg);
      addToast(msg, installed.length > 0 ? 'success' : 'info');
    } catch (e: unknown) {
      const errMsg = e instanceof Error ? e.message : String(e);
      if (errMsg.includes('404') || errMsg.toLowerCase().includes('not found')) {
        setResult('安装功能尚未部署');
        addToast('安装功能尚未部署', 'warning');
      } else {
        setResult(`安装失败：${errMsg}`);
        addToast(`安装失败：${errMsg}`, 'error');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Plug size={20} style={{ color: 'var(--color-primary)' }} />
        <h2 className="text-lg font-semibold" style={{ color: 'var(--color-text)' }}>
          从本地文件安装小程序
        </h2>
      </div>

      <div className="p-4 border" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
        <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          将 plugin.json 文件手动放置到 <code className="px-1 py-0.5 text-xs" style={{ background: 'var(--color-card-alt)', color: 'var(--color-text)' }}>app/plugin/&lt;slug&gt;/plugin.json</code> 后，
          点击下方按钮扫描并安装尚未注册到小程序表的项目。
        </p>

        <button
          onClick={handleScanInstall}
          disabled={busy}
          className="btn btn-primary btn-sm mt-3 flex items-center gap-2"
          style={{ minHeight: 36 }}
        >
          <FolderOpen size={14} />
          {busy ? '正在扫描…' : '扫描并安装未注册小程序'}
        </button>

        {result && (
          <p className="mt-3 text-xs" style={{ color: 'var(--color-text-muted)' }}>{result}</p>
        )}
      </div>
    </div>
  );
}
