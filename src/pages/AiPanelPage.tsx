import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Menu, Plus, MoreVertical, X, ThumbsUp, ThumbsDown, RefreshCw, AlertCircle, Send } from 'lucide-react';
import { aiApi, getToken, clearToken } from '../lib/api';
import type { AiChat, AiMsg } from '../types';
import type { AiDashboard, LocalChat } from './ai/types';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useApp } from '../lib/AppContext';
import { Sidebar, type SidebarActions, type Row } from './ai/Sidebar';
import { DashboardModal } from './ai/DashboardModal';
import { HelpModal, DiagModal, NoticeModal } from './ai/InfoModals';
import { GuestChatView } from './ai/GuestChatView';
import { ModeBar } from './ai/ModeBar';
import { presetOf, getCustomPrompt, setCustomPrompt } from './ai/modes';
import {
  deleteLocalChat,
  renameLocalChat,
  updateLocalChat,
  backupLocalTxt,
  localChats as readLocalChats,
} from './ai/localAi';
import pkg from '../../package.json';

interface AiPanelPageProps {}

// 列表/详情行的 status 为数字（0=active 1=archived）；status 端点入参为 'active'|'archived'
const isArchived = (chat: AiChat) =>
  chat.status === 1 || chat.status === 'archived';

export function AiPanelPage({ }: AiPanelPageProps) {
  const navigate = useNavigate();
  const { addToast, theme, setTheme } = useApp();
  // 双轨：游客=localStorage（TXT 本地存储）；登录=后端 ai_chats/ai_msgs
  const [isGuest] = useState(() => !getToken());
  const [chats, setChats] = useState<AiChat[]>([]);
  const [localChats, setLocalChats] = useState<LocalChat[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeChatId, setActiveChatId] = useState<number | null>(null);
  const [guestActiveId, setGuestActiveId] = useState<string | null>(null); // '0'=草稿/欢迎态
  const [searchQuery, setSearchQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);    // 侧栏下半功能菜单展开
  const [moreOpen, setMoreOpen] = useState(false);     // 顶栏 ⋯ 菜单
  const [sidebarOpen, setSidebarOpen] = useState(true); // ☰ 侧栏显隐（桌面收起/移动抽屉）
  const [clearNonce] = useState(0);
  const [modal, setModal] = useState<'dashboard' | 'help' | 'diag' | 'notice' | null>(null);

  // 会话管理：双轨统一拉全量（含已归档），侧栏按 status 分组渲染
  const loadChats = useCallback(async () => {
    if (isGuest) {
      setLocalChats(readLocalChats());
      setLoading(false);
      return;
    }
    try {
      const list = await aiApi.listChats(true);
      setChats(list);
    } catch {
    } finally {
      setLoading(false);
    }
  }, [isGuest]);

  useEffect(() => {
    loadChats();
  }, [loadChats]);

  // 把自动生成的标题同步到侧边栏列表
  const updateChatTitle = useCallback((id: number, title: string) => {
    setChats((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
  }, []);

  // 配额仪表盘：进页面加载，每次对话 end 后由 AiChatView 触发刷新
  const [dashboard, setDashboard] = useState<AiDashboard | null>(null);
  const loadDashboard = useCallback(async () => {
    try {
      setDashboard(await aiApi.dashboard());
    } catch {
      // 静默：仪表盘不可用不影响主流程
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  // ── 会话行操作（双轨：guest=localStorage，登录=后端）──
  const handleDeleteRow = async (row: Row) => {
    if (row.guest) {
      deleteLocalChat(row.id);
      if (guestActiveId === row.id) setGuestActiveId('0');
      setLocalChats(readLocalChats());
      addToast('会话已删除', 'success');
      return;
    }
    const id = Number(row.id);
    try {
      await aiApi.deleteChat(id);
      setChats((prev) => prev.filter((c) => c.id !== id));
      if (activeChatId === id) setActiveChatId(null);
      addToast('会话已删除', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : '删除失败', 'error');
    }
  };

  const handlePinRow = async (row: Row) => {
    if (row.guest) {
      updateLocalChat(row.id, { pinned: row.pinned ? 0 : 1 });
      setLocalChats(readLocalChats());
      addToast(row.pinned ? '已取消置顶' : '已置顶', 'success');
      return;
    }
    const chat = chats.find((c) => c.id === Number(row.id));
    if (!chat) return;
    const next = !chat.pinned;
    try {
      await aiApi.pinChat(chat.id, next);
      addToast(next ? '已置顶' : '已取消置顶', 'success');
      loadChats();
    } catch (err) {
      addToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleArchiveRow = async (row: Row) => {
    if (row.guest) {
      updateLocalChat(row.id, { status: row.archived ? 0 : 1 });
      setLocalChats(readLocalChats());
      addToast(row.archived ? '已恢复' : '已归档', 'success');
      return;
    }
    const chat = chats.find((c) => c.id === Number(row.id));
    if (!chat) return;
    const archived = isArchived(chat);
    try {
      await aiApi.setChatStatus(chat.id, archived ? 'active' : 'archived');
      addToast(archived ? '已恢复' : '已归档', 'success');
      loadChats();
    } catch (err) {
      addToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  };

  const handleRenameRow = async (row: Row, title: string) => {
    if (!title.trim()) return;
    if (row.guest) {
      renameLocalChat(row.id, title.trim());
      setLocalChats(readLocalChats());
      return;
    }
    try {
      await aiApi.renameChat(Number(row.id), title.trim());
      setChats((prev) => prev.map((c) => (c.id === Number(row.id) ? { ...c, title: title.trim() } : c)));
      addToast('已重命名', 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : '重命名失败', 'error');
    }
  };

  // 新建对话：进入草稿视图（chatId=0 / 游客 '0'），首条消息落库后由 onChatCreated 归位
  const handleNewChat = () => {
    if (isGuest) { setGuestActiveId('0'); setActiveChatId(null); }
    else { setActiveChatId(null); setGuestActiveId(null); }
    setSearchQuery('');
    setMoreOpen(false);
  };

  // ── 侧栏功能菜单（截图 1 下半）──
  const cycleTheme = () => {
    const order = ['light', 'dark', 'high1', 'high2'] as const;
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    const label = { light: '浅色', dark: '深色', high1: '高对比黑白', high2: '高对比暗黑' }[next];
    addToast(`外观模式：${label}（默认跟随系统）`, 'info');
  };

  const sidebarActions: SidebarActions = {
    onNew: handleNewChat,
    onSelect: (id) => {
      if (isGuest) { setGuestActiveId(id); setActiveChatId(null); }
      else { setActiveChatId(Number(id)); setGuestActiveId(null); }
    },
    onPin: handlePinRow,
    onArchive: handleArchiveRow,
    onRename: handleRenameRow,
    onDelete: handleDeleteRow,
    onDashboard: () => setModal('dashboard'),
    onTheme: cycleTheme,
    onLogin: () => { if (isGuest) navigate('/login'); },
    onBackup: () => { backupLocalTxt(); addToast('已导出 TXT（含本地游客会话；登录后云会话见仪表盘）', 'success'); },
    onNotice: () => setModal('notice'),
    onHelp: () => setModal('help'),
    onDiag: () => setModal('diag'),
    onChangelog: () => addToast(`${pkg.version} 更新日志由后台管理维护，前台暂未开放`, 'info'),
    onEn: () => addToast('英文界面暂未上线', 'info'),
  };

  // 顶栏标题行（截图 4：Bot 名 + 新对话/当前会话标题）
  const activeTitle = isGuest
    ? (guestActiveId ? (localChats.find((c) => c.id === guestActiveId)?.title ?? '新对话') : '新对话')
    : (activeChatId ? (chats.find((c) => c.id === activeChatId)?.title ?? '新对话') : '新对话');

  return (
    <div className="h-screen flex flex-row overflow-hidden" style={{ background: 'var(--color-bg-page)' }}>
      {/* 左侧边栏：对话历史 + 功能菜单（截图 1）；桌面 ☰ 收起 / 移动端抽屉 */}
      <Sidebar
        open={sidebarOpen}
        onClose={() => { if (window.innerWidth < 768) setSidebarOpen(false); }}
        isGuest={isGuest}
        chats={chats}
        localChats={localChats}
        loading={loading}
        activeId={isGuest ? (guestActiveId ?? null) : (activeChatId != null ? String(activeChatId) : null)}
        search={searchQuery}
        onSearch={setSearchQuery}
        actions={sidebarActions}
        menuOpen={menuOpen}
        onToggleMenu={() => setMenuOpen(!menuOpen)}
        version={String(pkg.version)}
      />

      {/* 主内容区 */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* 顶栏（截图 4/5）：☰ + Bot 名/标题 + ⋯ + ➕ */}
        <header
          className="relative flex items-center gap-2 px-3 py-2.5 border-b flex-shrink-0"
          style={{ borderColor: 'var(--color-divider)', background: 'var(--color-card)' }}
        >
          <button
            className="p-2 hover:bg-[var(--color-hover-bg)] transition-colors"
            style={{ color: 'var(--color-text-muted)' }}
            onClick={() => setSidebarOpen(!sidebarOpen)}
            title="对话历史"
          >
            <Menu size={18} />
          </button>

          <div className="flex items-center gap-2 flex-1 min-w-0">
            <div
              className="w-8 h-8 rounded-sm flex items-center justify-center flex-shrink-0 overflow-hidden"
              style={{ background: 'var(--color-primary)' }}
            >
              <img src="/logo.png" alt="弧光" className="w-6 h-6 object-contain" />
            </div>
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate" style={{ color: 'var(--color-text)' }}>
                弧光 AI
              </div>
              <div className="text-xs truncate" style={{ color: 'var(--color-text-muted)' }}>{activeTitle}</div>
            </div>
          </div>

          <div className="relative flex items-center gap-1">
            <button
              className="p-2 hover:bg-[var(--color-hover-bg)] transition-colors"
              style={{ color: 'var(--color-text-muted)' }}
              onClick={() => setMoreOpen(!moreOpen)}
              title="更多"
            >
              <MoreVertical size={18} />
            </button>
            {moreOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setMoreOpen(false)} />
                <div
                  className="absolute right-0 top-full mt-1 z-50 min-w-[160px] flex flex-col"
                  style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', boxShadow: 'var(--shadow-md)' }}
                >
                  <button
                    className="flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--color-hover-bg)] transition-colors"
                    style={{ color: 'var(--color-text)' }}
                    onClick={() => { setMoreOpen(false); navigate('/chat'); }}
                  >
                    返回主站
                  </button>
                  {isGuest ? (
                    <button
                      className="flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--color-hover-bg)] transition-colors"
                      style={{ color: 'var(--color-text)' }}
                      onClick={() => { setMoreOpen(false); navigate('/login'); }}
                    >
                      登录/注册
                    </button>
                  ) : (
                    <button
                      className="flex items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-[var(--color-hover-bg)] transition-colors"
                      style={{ color: 'var(--color-text)' }}
                      onClick={() => { clearToken(); setMoreOpen(false); navigate('/'); }}
                    >
                      退出登录
                    </button>
                  )}
                </div>
              </>
            )}
            <button
              className="p-2 hover:bg-[var(--color-hover-bg)] transition-colors"
              style={{ color: 'var(--color-text-muted)' }}
              onClick={handleNewChat}
              title="新建对话"
            >
              <Plus size={18} />
            </button>
          </div>
        </header>

        {/* 内容区域：双轨视图 */}
        <div className="flex-1 overflow-hidden">
          {isGuest ? (
            <GuestChatView
              key={`guest-${guestActiveId ?? '0'}`}
              chatId={guestActiveId ?? '0'}
              onChatCreated={(id) => {
                setGuestActiveId(id);
                setLocalChats(readLocalChats());
              }}
            />
          ) : activeChatId ? (
            <AiChatView
              key={`chat-${activeChatId}`}
              chatId={activeChatId}
              dashboard={dashboard}
              clearNonce={clearNonce}
              onRefresh={() => loadChats()}
              onRefreshDashboard={loadDashboard}
              onUpdateTitle={updateChatTitle}
              onLogout={() => navigate('/login')}
            />
          ) : (
            <AiChatView
              key="draft"
              chatId={0}
              dashboard={dashboard}
              clearNonce={clearNonce}
              onRefresh={() => loadChats()}
              onRefreshDashboard={loadDashboard}
              onUpdateTitle={updateChatTitle}
              onChatCreated={(id) => {
                setActiveChatId(id);
                loadChats();
              }}
              onLogout={() => navigate('/login')}
            />
          )}
        </div>
      </main>

      {/* 弹窗组（截图 2/3 仪表盘 + 帮助/诊断/公告） */}
      {modal === 'dashboard' && (
        <DashboardModal
          onClose={() => setModal(null)}
          isGuest={isGuest}
          dashboard={isGuest ? null : dashboard}
          onOpenChat={(id) => {
            setModal(null);
            setActiveChatId(id);
            setGuestActiveId(null);
          }}
        />
      )}
      {modal === 'help' && <HelpModal onClose={() => setModal(null)} />}
      {modal === 'diag' && <DiagModal onClose={() => setModal(null)} isGuest={isGuest} />}
      {modal === 'notice' && <NoticeModal onClose={() => setModal(null)} />}
    </div>
  );
}

// AI 聊天视图组件
// chatId=0 表示草稿会话（新建对话尚未发送首条消息）：
// 首条消息以 conv_id=0 走流式建会话，start 事件的 conv_id 即新会话 id（onChatCreated 回报父级）。
function AiChatView({
  chatId, dashboard, clearNonce, onRefresh, onRefreshDashboard, onUpdateTitle, onChatCreated, onLogout,
}: {
  chatId: number;
  dashboard: AiDashboard | null;
  clearNonce: number;
  onRefresh: () => void;
  onRefreshDashboard: () => void;
  onUpdateTitle: (chatId: number, title: string) => void;
  onChatCreated?: (chatId: number) => void;
  onLogout?: () => void;
}) {
  const { addToast } = useApp();
  const isDraft = chatId === 0;
  const [messages, setMessages] = useState<AiMsg[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [mode, setMode] = useState<'fast' | 'professional' | 'optimize'>('fast');
  const [deepThinking, setDeepThinking] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // 进行中的流式读取器（卸载/切换会话时中止）
  const streamReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);
  const loadChatSeqRef = useRef(0);
  const sendCountRef = useRef(0);
  const [sendError, setSendError] = useState<string | null>(null);

  // 侧边栏「清空消息」后重载本会话
  const clearNonceRef = useRef(clearNonce);
  useEffect(() => {
    if (clearNonce !== clearNonceRef.current) {
      clearNonceRef.current = clearNonce;
      setMessages([]);
      setSendError(null);
      loadChat();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearNonce]);

  const loadChat = useCallback(async () => {
    if (isDraft) return; // 草稿会话无落库数据
    const seq = ++loadChatSeqRef.current;
    try {
      const data = await aiApi.getChat(chatId);
      if (seq !== loadChatSeqRef.current) return;
      setSendError(null);
      setMessages(data.messages || []);
      if (data.mode) {
        setMode((['fast', 'professional', 'optimize'] as string[]).includes(data.mode)
          ? (data.mode as 'fast' | 'professional' | 'optimize')
          : 'fast');
      }
      if (data.deep_thinking) setDeepThinking(!!data.deep_thinking);
    } catch {
      if (seq !== loadChatSeqRef.current) return;
      addToast('加载失败', 'error');
    }
  }, [chatId, addToast]);

  useEffect(() => { loadChat(); }, [loadChat]);

  // 卸载时中止进行中的流式读取，避免串台写入其他会话
  useEffect(() => {
    return () => {
      streamReaderRef.current?.cancel().catch(() => {});
      streamReaderRef.current = null;
    };
  }, []);
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  // 自动调整 textarea 高度
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 200) + 'px';
    }
  }, [input]);

  // 自动标题：第一轮助手回复 end 后，若标题仍是默认「新对话」则静默生成
  const tryAutoTitle = useCallback(async () => {
    try {
      const detail = await aiApi.getChat(chatId);
      if ((detail.title || '').trim() !== '新对话') return;
      const result = await aiApi.generateTitle(chatId);
      if (result && result.title) {
        onUpdateTitle(chatId, result.title);
      }
    } catch {
      // 静默失败（已锁定 / 消息不足 / 上游不可用）
    }
  }, [chatId, onUpdateTitle]);

  /** 通用流式读取：逐字渲染 + 区分 quota_exceeded 与普通错误 + start 事件取新会话 id */
  const runStream = async (opts: {
    messages: AiMsg[];
    regenerate?: boolean;
    retry?: boolean;
    msgId?: number;
    onContent: (content: string) => void;
    onEnd: (content: string) => void;
    onQuota: () => void;
    onError: (msg: string) => void;
    /** conv_id=0 流式建会话时，start 事件携带新 conv_id */
    onStartConv?: (convId: number) => void;
  }) => {
    const events = await aiApi.streamChat(
      opts.messages, mode, deepThinking, chatId,
      opts.regenerate
        ? { regenerate: true, msgId: opts.msgId }
        : opts.retry ? { retry: true } : undefined,
    );
    if (!events) throw new Error('流式响应为空');
    const reader = events.getReader();
    streamReaderRef.current = reader;
    const decoder = new TextDecoder();
    let content = '';
    let buffer = '';
    let errorMsg: string | null = null;
    let quotaExceeded = false;
    // 解析单行 SSE：event: 行忽略（error 判定只看 data 载荷里的 error/code 字段）；JSON 坏行静默跳过
    const processLine = (rawLine: string) => {
      const line = rawLine.trim();
      if (!line.startsWith('data: ')) return;
      let parsed: { content?: string; done?: boolean; error?: string; code?: string; conv_id?: number };
      try {
        parsed = JSON.parse(line.slice(6));
      } catch {
        return;
      }
      if (parsed.error !== undefined) {
        quotaExceeded = parsed.code === 'quota_exceeded';
        errorMsg = parsed.error;
        return;
      }
      if (typeof parsed.conv_id === 'number' && parsed.conv_id > 0) {
        opts.onStartConv?.(parsed.conv_id);
      }
      if (parsed.content) {
        content += parsed.content;
        opts.onContent(content);
      }
    };
    try {
      while (!errorMsg) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) processLine(line);
      }
      if (!errorMsg && buffer.trim()) processLine(buffer);
      void decoder.decode();
    } finally {
      streamReaderRef.current = null;
    }
    if (errorMsg) {
      try { await reader.cancel(); } catch { /* 流已结束则忽略 */ }
      if (quotaExceeded) opts.onQuota();
      else opts.onError(errorMsg);
      return; // SSE 错误已分发；仅网络/超时异常会抛给调用方 catch
    }
    opts.onEnd(content);
  };

  const handleSend = async () => {
    if (!input.trim() || sending || quotaExhausted) return;
    // 自定义提示词（模式条 ▾ 输入项）：一次性前缀到发送内容（用户气泡仍显示原文）
    const cp = getCustomPrompt();
    const userMsg: AiMsg = {
      id: Date.now(),
      role: 'user',
      content: input.trim(),
      mode,
      deep_thinking: deepThinking ? 1 : 0,
      create_time: Math.floor(Date.now() / 1000)
    };
    const allMessages = [...messages, userMsg];
    setMessages(allMessages);
    setInput('');
    setSending(true);
    setStreamingContent('');
    setSendError(null);
    let newConvId: number | null = null; // 草稿会话：start 事件回报的新会话 id
    try {
      await runStream({
        // 自定义提示词仅作用于本次发送（后端落库 user 行含前缀；本地气泡显示原文）
        messages: cp ? [...allMessages.slice(0, -1), { ...userMsg, content: `${cp}\n\n${userMsg.content}` }] : allMessages,
        // 草稿（chatId=0）以 conv_id=0 发送，后端流式建会话并落库 user 消息
        onContent: (c) => setStreamingContent(c),
        onStartConv: (id) => { newConvId = id; },
        onEnd: (content) => {
          if (content) {
            setMessages((prev) => [
              ...prev,
              {
                id: Date.now() + 1,
                role: 'assistant',
                content,
                mode,
                deep_thinking: deepThinking ? 1 : 0,
                create_time: Math.floor(Date.now() / 1000)
              },
            ]);
          }
          setStreamingContent('');
          sendCountRef.current += 1;
          if (isDraft) {
            // 新建会话（conv_id=0 创建后）：回报新 id 并静默生成自动标题
            if (newConvId && onChatCreated) {
              void (async () => {
                try {
                  const result = await aiApi.generateTitle(newConvId);
                  if (result && result.title) {
                    onUpdateTitle(newConvId, result.title);
                  }
                } catch {
                  // 静默失败（已锁定 / 消息不足 / 上游不可用）
                }
              })();
              onChatCreated(newConvId);
              onRefresh();
            } else {
              onRefresh();
            }
            onRefreshDashboard();
            return;
          }
          onRefresh();
          onRefreshDashboard();
          // 用 DB 数据归一化本地消息 id（feedback/regenerate 依赖真实 id）
          void loadChat();
          // 第一轮回复完成后尝试自动标题（静默）
          if (sendCountRef.current === 1) void tryAutoTitle();
        },
        onQuota: () => {
          addToast('今日额度已用完', 'error');
          onRefreshDashboard();
        },
        onError: (msg) => {
          setSendError(msg);
          addToast('回复失败，可点消息上重试', 'error');
          if (!isDraft) {
            // 失败时后端已落 failed=1 留痕行：刷新让「重试」气泡可见
            void loadChat();
          }
        },
      });
    } catch (err) {
      // 网络/超时等未走 SSE 的异常在此兜底（含 SSE 开启前的 JSON 校验错误：400/404）
      setSendError(err instanceof Error ? err.message : '发送失败');
      addToast(err instanceof Error ? err.message : '发送失败', 'error');
    } finally {
      setSending(false);
      if (cp) setCustomPrompt(''); // 自定义提示词为一次性前缀，发送后清除
    }
  };

  // 配额耗尽（remaining===0）时禁用输入
  const quotaExhausted = dashboard?.remaining === 0;

  /** 重新生成：挂在最后一条已落库助手回复（非 variant、有 user 前驱）上 */
  const handleRegenerate = async () => {
    const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (!lastAssistant || sending) return;
    if ((lastAssistant.variant_of ?? 0) > 0 || !Number.isFinite(lastAssistant.id)) return;
    // 简单校验：存在 user 前驱（后端对无 user 前驱会 400）
    const hasUserPredecessor = messages.some((m) => m.role === 'user');
    if (!hasUserPredecessor) return;
    setSending(true);
    setStreamingContent('');
    setSendError(null);
    try {
      await runStream({
        messages,
        regenerate: true,
        msgId: lastAssistant.id,
        onContent: (c) => setStreamingContent(c),
        onEnd: (content) => {
          setStreamingContent('');
          if (content) {
            setMessages((prev) => [
              ...prev,
              {
                id: Date.now() + 1,
                role: 'assistant',
                content,
                mode,
                deep_thinking: deepThinking ? 1 : 0,
                create_time: Math.floor(Date.now() / 1000),
                variant_of: lastAssistant.id,
              },
            ]);
          }
          onRefresh();
          onRefreshDashboard();
          // 归一化：新变体行的真实 id / variant_of 来自 DB
          void loadChat();
        },
        onQuota: () => {
          addToast('今日额度已用完', 'error');
          onRefreshDashboard();
        },
        onError: (msg) => {
          setSendError(msg);
          addToast('回复失败，可点消息上重试', 'error');
        },
      });
    } catch {
      // 已分发
    } finally {
      setSending(false);
    }
  };

  /** 重试：failed=1 的助手气泡原地修复 */
  const handleRetry = async () => {
    if (sending) return;
    setSending(true);
    setStreamingContent('');
    setSendError(null);
    try {
      await runStream({
        messages,
        retry: true,
        onContent: (c) => setStreamingContent(c),
        onEnd: (content) => {
          setStreamingContent('');
          if (content) {
            // 原地修复：刷新该会话消息（后端已修复 failed=1 行）
            loadChat();
            onRefresh();
          }
          onRefreshDashboard();
        },
        onQuota: () => {
          addToast('今日额度已用完', 'error');
          onRefreshDashboard();
        },
        onError: (msg) => {
          setSendError(msg);
          addToast('回复失败，可点消息上重试', 'error');
          // 重试本身失败时刷新，让 failed=1 留痕行可见
          loadChat();
        },
      });
    } catch {
      // 已分发
    } finally {
      setSending(false);
    }
  };

  /** 点赞 / 点踩（点当前值=撤销发 0） */
  const handleFeedback = async (msg: AiMsg, value: 0 | 1 | 2) => {
    setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, feedback: value } : m)));
    try {
      await aiApi.setMsgFeedback(chatId, msg.id, value);
      addToast(value === 0 ? '已取消反馈' : value === 1 ? '已点赞' : '已点踩', 'success');
    } catch (err) {
      // 回滚
      setMessages((prev) => prev.map((m) =>
        m.id === msg.id ? { ...m, feedback: (msg.feedback ?? 0) } : m));
      addToast(err instanceof Error ? err.message : '反馈失败', 'error');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  // 「重新生成」入口：最后一条已落库助手回复（非 variant、非 failed，且存在 user 消息）
  let lastAssistantId: number | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'assistant') { lastAssistantId = messages[i].id; break; }
  }
  const lastAssistant = lastAssistantId !== null
    ? messages.find((m) => m.id === lastAssistantId) ?? null
    : null;
  const canRegenerate = !!(
    lastAssistant &&
    !sending &&
    (lastAssistant.variant_of ?? 0) === 0 &&
    lastAssistant.failed !== 1 &&
    messages.some((m) => m.role === 'user')
  );

  const handleQuickPrompt = (prompt: string) => {
    if (quotaExhausted) return;
    setInput(prompt);
    textareaRef.current?.focus();
  };

  // 模式条当前高亮预设（截图 4：快迭/专业/深度思考/优化）
  const activeKey = presetOf(mode, deepThinking);

  return (
    <div className="h-full flex flex-col">
      {/* 消息列表 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {sendError && (
          <div
            className="flex items-center gap-2 px-3 py-2 text-sm"
            style={{ background: 'var(--color-error-bg)', border: '1px solid var(--color-error)', color: 'var(--color-error)' }}
          >
            <AlertCircle size={16} />
            <span className="flex-1">{sendError}</span>
            <button onClick={() => setSendError(null)} title="关闭" style={{ color: 'inherit' }}>
              <X size={14} />
            </button>
          </div>
        )}
        {messages.length === 0 && !streamingContent ? (
          /* 欢迎页布局（截图 4）：中央 logo + 问候语 */
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div
              className="w-16 h-16 rounded-sm flex items-center justify-center mb-4 overflow-hidden"
              style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-divider)' }}
            >
              <img src="/logo.png" alt="弧光" className="w-12 h-12 object-contain" />
            </div>
            <div className="text-lg font-bold mb-1.5" style={{ color: 'var(--color-text)' }}>
              您好呀～我是弧光 AI 助手
            </div>
            <div className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              请问有什么可以帮您?
            </div>
          </div>
        ) : (
          <>
            {messages.map((msg) => {
              const isAssistant = msg.role === 'assistant';
              const failed = isAssistant && msg.failed === 1;
              const isLastMsg = msg.id === lastAssistantId;
              return (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] p-3 text-sm leading-relaxed rounded-sm ${
                      msg.role === 'user'
                        ? 'rounded-tr-sm'
                        : 'rounded-tl-sm'
                    }`}
                    style={{
                      background: msg.role === 'user'
                        ? 'var(--color-primary)'
                        : failed ? 'var(--color-error-bg)' : 'var(--color-card-alt)',
                      color: msg.role === 'user' ? '#fff' : 'var(--color-text)',
                      border: msg.role !== 'user'
                        ? (failed ? '1px solid var(--color-error)' : '1px solid var(--color-divider)')
                        : 'none'
                    }}
                  >
                    {failed && (
                      <div className="flex items-center gap-1.5 mb-2 text-xs" style={{ color: 'var(--color-error)' }}>
                        <AlertCircle size={12} />
                        <span>回复失败</span>
                      </div>
                    )}
                    {isAssistant ? (
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        className="markdown-body prose prose-sm max-w-none"
                      >
                        {msg.content}
                      </ReactMarkdown>
                    ) : (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    )}
                    {isAssistant && (
                      <div className="mt-2 flex items-center gap-1 pt-2" style={{ borderTop: '1px solid var(--color-divider)' }}>
                        <button
                          className="p-1 transition-colors"
                          style={{
                            color: msg.feedback === 1 ? 'var(--color-success)' : 'var(--color-text-muted)',
                            background: msg.feedback === 1 ? 'var(--color-success-bg)' : 'transparent'
                          }}
                          title={msg.feedback === 1 ? '取消点赞' : '点赞'}
                          onClick={() => handleFeedback(msg, msg.feedback === 1 ? 0 : 1)}
                        >
                          <ThumbsUp size={13} />
                        </button>
                        <button
                          className="p-1 transition-colors"
                          style={{
                            color: msg.feedback === 2 ? 'var(--color-error)' : 'var(--color-text-muted)',
                            background: msg.feedback === 2 ? 'var(--color-error-bg)' : 'transparent'
                          }}
                          title={msg.feedback === 2 ? '取消点踩' : '点踩'}
                          onClick={() => handleFeedback(msg, msg.feedback === 2 ? 0 : 2)}
                        >
                          <ThumbsDown size={13} />
                        </button>
                        {isLastMsg && canRegenerate && !failed && (
                          <button
                            className="flex items-center gap-1 px-1.5 py-1 text-xs transition-colors"
                            style={{ color: 'var(--color-text-muted)', background: 'transparent' }}
                            title="重新生成"
                            onClick={handleRegenerate}
                          >
                            <RefreshCw size={12} />
                            <span>重新生成</span>
                          </button>
                        )}
                        {failed && (
                          <button
                            className="flex items-center gap-1 px-1.5 py-1 text-xs transition-colors"
                            style={{ color: 'var(--color-error)', background: 'var(--color-error-bg)' }}
                            title="重试"
                            onClick={handleRetry}
                          >
                            <RefreshCw size={12} />
                            <span>重试</span>
                          </button>
                        )}
                        {(msg.variant_of ?? 0) > 0 && (
                          <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                            变体
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            {streamingContent && (
              <div className="flex justify-start">
                <div
                  className="max-w-[85%] p-3 rounded-sm rounded-tl-sm"
                  style={{
                    background: 'var(--color-card-alt)',
                    border: '1px solid var(--color-divider)'
                  }}
                >
                  <ReactMarkdown 
                    remarkPlugins={[remarkGfm]}
                    className="markdown-body prose prose-sm max-w-none"
                  >
                    {streamingContent}
                  </ReactMarkdown>
                  <span 
                    className="inline-block w-1.5 h-4 ml-0.5 animate-pulse"
                    style={{ background: 'var(--color-primary)' }}
                  />
                </div>
              </div>
            )}
          </>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* 输入区域（截图 4 底部）：模式切换条悬浮居中 + 输入容器 + 圆形发送钮 */}
      <div
        className="px-4 py-3 border-t flex-shrink-0"
        style={{ borderColor: 'var(--color-divider)', background: 'var(--color-card)' }}
      >
        {quotaExhausted && (
          <div
            className="flex items-center gap-2 mb-2 text-xs"
            style={{ color: 'var(--color-error)', background: 'var(--color-error-bg)' }}
          >
            <AlertCircle size={13} />
            <span>今日额度已用完，输入已禁用</span>
          </div>
        )}
        <div className="relative max-w-4xl mx-auto">
          {/* 模式切换条（⚡快迭 / 🏔专业 / 🧠深度思考 / ✨优化 + ▾） */}
          <div className="flex justify-center mb-2">
            <div className="relative">
              <ModeBar
                activeKey={activeKey}
                onSelect={(p) => {
                  setMode(p.mode);
                  setDeepThinking(p.deepThinking);
                }}
                onQuickPrompt={handleQuickPrompt}
              />
            </div>
          </div>
          {/* 输入容器：textarea + 容器内 hint + 圆形发送钮 */}
          <div
            className="relative flex items-end gap-2 p-2"
            style={{
              background: 'var(--color-card-alt)',
              border: '1px solid var(--color-border)',
              borderRadius: '3px',
            }}
          >
            <div className="flex-1 min-w-0">
              <textarea
                ref={textareaRef}
                rows={1}
                className="w-full resize-none px-1 py-1 text-sm"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={quotaExhausted ? '今日额度已用完' : '请输入问题...'}
                disabled={sending || quotaExhausted}
                style={{ background: 'transparent', color: 'var(--color-text)' }}
              />
              <div className="px-1 pb-0.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                Enter 发送 · Shift + Enter 换行
              </div>
            </div>
            <button
              className="w-9 h-9 flex items-center justify-center flex-shrink-0 transition-opacity"
              style={{
                background: !input.trim() || quotaExhausted ? 'var(--color-border)' : 'var(--color-primary)',
                color: '#fff',
                borderRadius: '50%',
                opacity: sending ? 0.6 : 1,
              }}
              onClick={handleSend}
              disabled={sending || !input.trim() || quotaExhausted}
              title="发送"
            >
              {sending ? (
                <div
                  className="w-4 h-4 border-2 animate-spin rounded-full"
                  style={{ borderColor: '#fff', borderTopColor: 'transparent' }}
                />
              ) : (
                <Send size={16} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
