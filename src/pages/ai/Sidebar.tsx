// 对话历史侧栏（截图 1/5 布局）：logo+「对话历史/TXT 本地存储」+X、最近对话+「+」、
// 搜索、徽章（会话 N | 置顶 N | 归档 N）、会话列表（空态文案对齐截图）、下半功能菜单、底栏 游客/EN。
// 双轨：登录=后端会话（AiChat[]），游客=localStorage（LocalChat[]），互不混用。
import {
  Bot, X, Plus, Search,
  BarChart3, Moon, UserPlus, Download, Megaphone, Keyboard,
  Activity, ScrollText, ChevronUp, ChevronDown, Globe,
  Pin, Archive, Pencil, Trash2, MessageSquare,
} from 'lucide-react';
import type { AiChat } from '../../types';
import type { LocalChat } from './types';

export interface Row {
  id: string;
  title: string;
  time: number;
  pinned: boolean;
  archived: boolean;
  guest: boolean;
}

export interface SidebarActions {
  onNew: () => void;
  onSelect: (id: string) => void;
  onPin: (row: Row) => void;
  onArchive: (row: Row) => void;
  onRename: (row: Row, title: string) => void;
  onDelete: (row: Row) => void;
  onDashboard: () => void;
  onTheme: () => void;
  onLogin: () => void;
  onBackup: () => void;
  onNotice: () => void;
  onHelp: () => void;
  onDiag: () => void;
  onChangelog: () => void;
  onEn: () => void;
}

export function Sidebar({
  open, onClose, isGuest, chats, localChats, loading, activeId, search, onSearch,
  actions, menuOpen, onToggleMenu, version,
}: {
  open: boolean;
  onClose: () => void;
  isGuest: boolean;
  chats: AiChat[];
  localChats: LocalChat[];
  loading: boolean;
  activeId: string | null;
  search: string;
  onSearch: (s: string) => void;
  actions: SidebarActions;
  menuOpen: boolean;
  onToggleMenu: () => void;
  version: string;
}) {
  const rows: Row[] = isGuest
    ? localChats.map((c) => ({
        id: c.id, title: c.title || '未命名对话', time: c.update_time,
        pinned: !!c.pinned, archived: c.status === 1, guest: true,
      }))
    : chats.map((c) => ({
        id: String(c.id), title: c.title || '未命名对话',
        time: c.update_time || c.create_time,
        pinned: !!c.pinned, archived: c.status === 1 || c.status === 'archived',
        guest: false,
      }));

  const q = search.trim().toLowerCase();
  const visible = q
    ? rows.filter((r) => r.title.toLowerCase().includes(q) || (isGuest && (localChats.find((c) => c.id === r.id)?.first_msg ?? '').toLowerCase().includes(q)))
    : rows;
  const pinned = visible.filter((r) => r.pinned && !r.archived);
  const activeRows = visible.filter((r) => !r.pinned && !r.archived);
  const archived = visible.filter((r) => r.archived);

  const menuItems = [
    { icon: BarChart3, label: '用户仪表盘', tail: isGuest ? '游客' : undefined, onClick: actions.onDashboard },
    { icon: Moon, label: '外观模式', tail: '跟随系统', onClick: actions.onTheme },
    isGuest
      ? { icon: UserPlus, label: '登录/注册', tail: '>', onClick: actions.onLogin }
      : { icon: Bot, label: '当前账号（已登录）', tail: undefined, onClick: () => {} },
    { icon: Download, label: '备份全部会话', tail: 'TXT', onClick: actions.onBackup },
    { icon: Megaphone, label: '站点公告', tail: 'i', onClick: actions.onNotice },
    { icon: Keyboard, label: '快捷键与使用帮助', tail: '?', onClick: actions.onHelp },
    { icon: Activity, label: '界面运行诊断', tail: `${version}`, onClick: actions.onDiag },
    { icon: ScrollText, label: `${version}·更新日志`, tail: '后台管理', onClick: actions.onChangelog },
  ];

  const renderRow = (r: Row) => (
    <div
      key={r.id}
      className="group relative px-3 py-2.5 cursor-pointer transition-all duration-150"
      style={activeId === r.id ? { background: 'var(--color-primary-light)', borderLeft: '3px solid var(--color-primary)' } : { borderLeft: '3px solid transparent' }}
      onClick={() => { actions.onSelect(r.id); onClose(); }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {r.pinned && <Pin size={11} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />}
        <span className="text-sm truncate flex-1" style={{ color: 'var(--color-text)' }}>{r.title}</span>
        <span className="text-xs flex-shrink-0" style={{ color: 'var(--color-text-muted)' }}>
          {new Date(r.time * 1000).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })}
        </span>
      </div>
      <div className="flex items-center gap-1 mt-0.5">
        <button className="p-1 hover:bg-[var(--color-hover-bg)] transition-colors rounded" style={{ color: 'var(--color-text-muted)' }} title={r.pinned ? '取消置顶' : '置顶'}
          onClick={(e) => { e.stopPropagation(); actions.onPin(r); }}>
          <Pin size={12} style={{ opacity: r.pinned ? 0 : 0.55 }} />
        </button>
        <button className="p-1 hover:bg-[var(--color-hover-bg)] transition-colors rounded" style={{ color: 'var(--color-text-muted)' }} title={r.archived ? '恢复' : '归档'}
          onClick={(e) => { e.stopPropagation(); actions.onArchive(r); }}>
          <Archive size={12} style={{ opacity: r.archived ? 0 : 0.55 }} />
        </button>
        {!r.guest && (
          <button className="p-1 hover:bg-[var(--color-hover-bg)] transition-colors rounded" style={{ color: 'var(--color-text-muted)' }} title="重命名"
            onClick={(e) => { e.stopPropagation(); const t = window.prompt('重命名会话：', r.title); if (t && t.trim()) actions.onRename(r, t.trim()); }}>
            <Pencil size={12} style={{ opacity: 0.55 }} />
          </button>
        )}
        <button className="p-1 hover:bg-[var(--color-hover-bg)] transition-colors rounded" style={{ color: 'var(--color-error)' }} title="删除"
          onClick={(e) => { e.stopPropagation(); if (window.confirm(`确定删除「${r.title}」？`)) actions.onDelete(r); }}>
          <Trash2 size={12} style={{ opacity: 0.55 }} />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* 移动端遮罩 */}
      {open && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 flex flex-col transition-transform duration-200 md:static md:translate-x-0 md:shrink-0 md:border-r ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ background: 'var(--color-card)', borderColor: 'var(--color-divider)' }}
      >
        {/* 头部：logo + 对话历史 + 副标题 + X */}
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--color-divider)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'var(--color-primary)' }}>
              <Bot size={18} color="#fff" />
            </div>
            <div>
              <div className="font-semibold text-sm" style={{ color: 'var(--color-text)' }}>对话历史</div>
              <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                {isGuest ? 'TXT 本地存储' : '云端同步存储'}
              </div>
            </div>
          </div>
          <button className="p-1.5" style={{ color: 'var(--color-text-muted)' }} onClick={onClose} title="收起">
            <X size={18} />
          </button>
        </div>

        {/* 最近对话 + 「+」 */}
        <div className="flex items-center justify-between px-4 pt-3 pb-1.5">
          <span className="text-xs font-medium" style={{ color: 'var(--color-text-secondary)' }}>最近对话</span>
          <button className="p-1.5 hover:bg-[var(--color-hover-bg)] transition-colors rounded" style={{ color: 'var(--color-text)' }} title="新对话"
            onClick={() => { actions.onNew(); onClose(); }}>
            <Plus size={16} />
          </button>
        </div>

        {/* 搜索会话 */}
        <div className="px-4 pb-2">
          <div className="relative">
            <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: 'var(--color-text-muted)' }} />
            <input
              type="text"
              placeholder="搜索会话"
              value={search}
              onChange={(e) => onSearch(e.target.value)}
              className="w-full pl-8 pr-7 py-1.5 text-sm"
              style={{
                background: 'var(--color-card-alt)',
                border: '1px solid var(--color-border)',
                color: 'var(--color-text)',
                borderRadius: '3px',
              }}
            />
            {search && (
              <button className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1" style={{ color: 'var(--color-text-muted)' }}
                onClick={() => onSearch('')} title="清除">
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* 徽章：会话 N | 置顶 N | 归档 N */}
        <div className="mx-4 mb-2 px-3 py-1.5 flex items-center justify-between text-xs"
          style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border-light)', borderRadius: '3px', color: 'var(--color-text-secondary)' }}>
          <span>会话 {rows.length}</span>
          <span>置顶 {rows.filter((r) => r.pinned && !r.archived).length}</span>
          <span>归档 {rows.filter((r) => r.archived).length}</span>
        </div>

        {/* 会话列表 */}
        <div className="flex-1 overflow-y-auto py-1" style={{ minHeight: 80 }}>
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <div className="w-5 h-5 border-2 animate-spin rounded-full" style={{ borderColor: 'var(--color-border)', borderTopColor: 'var(--color-primary)' }} />
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center gap-1">
              <MessageSquare size={20} style={{ color: 'var(--color-text-muted)', marginBottom: 6 }} />
              <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>还没有对话。</div>
              <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>发送第一条消息后会自动保存。</div>
            </div>
          ) : visible.length === 0 ? (
            <div className="px-3 py-4 text-xs text-center" style={{ color: 'var(--color-text-muted)' }}>未找到匹配「{search}」的会话</div>
          ) : (
            <>
              {pinned.map(renderRow)}
              {activeRows.map(renderRow)}
              {archived.length > 0 && (
                <div className="px-3 pt-2 pb-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>已归档</div>
              )}
              {archived.map(renderRow)}
            </>
          )}
        </div>

        {/* 下半功能菜单（展开态） */}
        {menuOpen && (
          <div className="border-t overflow-y-auto" style={{ borderColor: 'var(--color-divider)', maxHeight: '42%' }}>
            {menuItems.map((item, i) => (
              <button
                key={i}
                className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm hover:bg-[var(--color-hover-bg)] transition-colors"
                style={{ color: 'var(--color-text)' }}
                onClick={item.onClick}
              >
                <item.icon size={15} style={{ color: 'var(--color-text-light)' }} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.tail && <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{item.tail}</span>}
              </button>
            ))}
          </div>
        )}

        {/* 底栏：身份 + 展开/收起 + EN */}
        <div className="border-t px-3 py-2.5 space-y-1.5" style={{ borderColor: 'var(--color-divider)' }}>
          <button className="w-full flex items-center gap-2.5 px-2 py-2 hover:bg-[var(--color-hover-bg)] transition-colors" onClick={onToggleMenu}>
            <div className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0"
              style={{ background: isGuest ? 'var(--color-card-alt)' : 'var(--color-primary)', border: isGuest ? '1px solid var(--color-border)' : 'none' }}>
              {isGuest ? <Bot size={14} style={{ color: 'var(--color-text-muted)' }} /> : <span className="text-xs font-semibold text-white">我</span>}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <div className="text-sm font-medium truncate" style={{ color: 'var(--color-text)' }}>{isGuest ? '游客' : '已登录'}</div>
              <div className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>{menuOpen ? '点击收起功能菜单' : '点击展开功能菜单'}</div>
            </div>
            {menuOpen ? <ChevronUp size={14} style={{ color: 'var(--color-text-muted)' }} /> : <ChevronDown size={14} style={{ color: 'var(--color-text-muted)' }} />}
          </button>
          <button className="w-full flex items-center gap-2.5 px-2 py-1.5 text-sm hover:bg-[var(--color-hover-bg)] transition-colors"
            style={{ color: 'var(--color-text-secondary)' }} onClick={actions.onEn}>
            <Globe size={14} />
            <span>EN</span>
          </button>
        </div>
      </aside>
    </>
  );
}
