import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  LogOut,
  MessagesSquare,
  ShieldCheck,
  ArrowLeft,
  Bell,
} from 'lucide-react';
import type { UserInfo, Conversation, GroupInfo, ChatMessage, PrivateMessage } from '../types';
import { clearToken, conversationApi, socialApi, messageApi, groupApi } from '../lib/api';
import { useApp } from '../lib/AppContext';
import { Avatar } from '../components/Avatar';
import { ChatSidebarNav } from '../components/ChatSidebarNav';
import { ChatSidebarContent } from '../components/ChatSidebarContent';
import { RoomChatView } from '../components/RoomChatView';
import { PrivateChatView } from '../components/PrivateChatView';
import { GroupChatView } from '../components/GroupChatView';
import { SettingsModal } from '../components/SettingsModal';
import { CreateRoomModal } from '../components/CreateRoomModal';
import { InstallPrompt } from '../components/InstallPrompt';
import { BeginnerGuide } from '../components/BeginnerGuide';
import { RoomSettingsModal } from '../components/RoomSettingsModal';
import { ForwardDialog } from '../components/ForwardDialog';
import { ReportDialog } from '../components/ReportDialog';
import type { SidebarCategory } from '../components/chat-types';
import { useChatRooms } from '../lib/useChatRooms';
import { useLongPolling, type LongPollContext } from '../lib/useLongPolling';
import { useMobileView, type MobileView } from '../lib/useMobileView';
import type { NotificationItem } from '../lib/api';
import { MobileTabBar, type MobileTab } from '../components/MobileTabBar';

interface ChatPageProps {
  user: UserInfo;
  onLogout: () => void;
}

const REFRESH_INTERVAL = 30000;

export function ChatPage({ user, onLogout }: ChatPageProps) {
  const { addToast } = useApp();
  const navigate = useNavigate();

  // 移动端响应式
  const [rightCollapsed, setRightCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.matchMedia('(max-width: 1099px)').matches
  );
  const { isMobile, isNarrow, mobileView, setMobileView } = useMobileView({
    onNarrowChange: (narrow) => setRightCollapsed(narrow),
  });

  // 侧边栏状态
  const [category, setCategory] = useState<SidebarCategory>('recent');
  const [indicatorTop, setIndicatorTop] = useState(24);
  const [indicatorHeight, setIndicatorHeight] = useState(40);
  const categoryBtnRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [showLabels, setShowLabels] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState<SidebarCategory | 'members' | null>(null);

  // 移动端底部 Tab 导航状态（5 Tab：弧光/聊天室/群聊/通讯录/更多）
  const [mobileActiveTab, setMobileActiveTab] = useState<MobileTab>('arcle');

  // 发送成功后触发 MessageList 瞬时滚到底部（自增即可，组件内 effect 监听该值）
  const [scrollSignal, setScrollSignal] = useState(0);

  // 群聊状态
  const [activeGroup, setActiveGroup] = useState<GroupInfo | null>(null);
  const [groupListKey, setGroupListKey] = useState(0);

  // 私聊状态
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [privateTarget, setPrivateTarget] = useState<number | null>(null);
  const [showPrivate, setShowPrivate] = useState(false);

  // 转发/举报
  const [forwardMsg, setForwardMsg] = useState<ChatMessage | null>(null);
  const [reportMsg, setReportMsg] = useState<ChatMessage | null>(null);
  const [forwarding, setForwarding] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);

  // ===== 全局私聊轮询：一次拉全所有会话的新消息（取代旧「只轮询选中会话」），
  //  左侧列表徽标/预览即时更新，点开会话时清未读（handleOpenConvIdChange 持久化） =====
  const privLastIdRef = useRef(0); // 全局消息游标：已见的最大消息 id（跨会话共享）
  const openConvIdRef = useRef<number | null>(null); // 当前打开的私聊会话（PrivateChatView 上报）
  const conversationsRef = useRef<Conversation[]>([]);
  useEffect(() => {
    conversationsRef.current = conversations;
  }, [conversations]);
  const [livePrivBatch, setLivePrivBatch] = useState<{ msgs: PrivateMessage[]; seq: number }>({
    msgs: [],
    seq: 0,
  });
  const livePrivSeqRef = useRef(0);

  // 刷新会话列表，并用列表里的 last_message_id 播种/推进全局轮询游标
  const refreshConversations = useCallback(() => {
    return conversationApi
      .list()
      .then((list) => {
        const mx = list.reduce((acc, c) => Math.max(acc, c.last_message_id ?? 0), 0);
        privLastIdRef.current = Math.max(privLastIdRef.current, mx);
        setConversations(list);
      })
      .catch(() => {});
  }, []);

  // 点开会话（所有入口经 PrivateChatView 上报）：立即清本地徽标 + 后端持久化已读，
  // 保证 30s 列表刷新后未读不「复活」
  const handleOpenConvIdChange = useCallback((id: number | null) => {
    openConvIdRef.current = id;
    if (id) {
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
      conversationApi.markRead(id).catch(() => {});
    }
  }, []);

  const privPollFnRef = useRef<(ctx: LongPollContext) => Promise<PrivateMessage[]>>(async () => []);
  const privOnMsgRef = useRef<(list: PrivateMessage[]) => void>(() => {});
  privPollFnRef.current = async (ctx) => {
    if (!privLastIdRef.current) return []; // 列表未加载（游标未播种）：1s 节流空转，不发请求
    const data = await conversationApi.pollAll(privLastIdRef.current, ctx.signal);
    return data.messages ?? [];
  };
  privOnMsgRef.current = (list) => {
    if (list.length === 0) return;
    // 推进全局游标到本轮最大 id（按 id 去重，不漏不重）
    privLastIdRef.current = Math.max(privLastIdRef.current, ...list.map((m) => m.id));
    const openId = openConvIdRef.current;
    // 打开会话的新消息：推进给 PrivateChatView 追加气泡（视图内按 id 去重 + 响铃）
    if (openId) {
      const forView = list.filter((m) => m.conversation_id === openId);
      if (forView.length > 0) {
        livePrivSeqRef.current += 1;
        setLivePrivBatch({ msgs: forView, seq: livePrivSeqRef.current });
      }
      // 打开中的会话收到的对方消息直接持久化已读，防止徽标刷新后复活
      if (list.some((m) => m.conversation_id === openId && m.sender_id !== currentUser.id)) {
        conversationApi.markRead(openId).catch(() => {});
      }
    }
    // 左侧会话列表：预览 / 时间即时更新；未读徽标 —— 打开中的会话恒 0，
    // 其余会话每条对方新消息 +1（自己发的不计）
    setConversations((prev) =>
      prev.map((c) => {
        const batch = list.filter((m) => m.conversation_id === c.id);
        if (batch.length === 0) return c;
        const latest = batch[batch.length - 1];
        const fromOther = batch.filter((m) => m.sender_id !== currentUser.id).length;
        return {
          ...c,
          last_message: latest.content,
          last_message_time: latest.create_time,
          last_message_fmt: latest.create_time_fmt,
          unread: c.id === openId ? 0 : (c.unread ?? 0) + fromOther,
        };
      }),
    );
    // 批次里出现列表中没有的会话（对方刚创建的新会话）：刷新一次补全行
    if (list.some((m) => !conversationsRef.current.some((c) => c.id === m.conversation_id))) {
      refreshConversations();
    }
  };
  useLongPolling<PrivateMessage[]>({
    pollFn: (ctx) => privPollFnRef.current(ctx),
    deps: [],
    onMessage: (list) => privOnMsgRef.current(list),
  });

  // 弹窗状态
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showRoomSettings, setShowRoomSettings] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [currentUser, setCurrentUser] = useState<UserInfo>(user);

  // 通知中心
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifList, setNotifList] = useState<NotificationItem[]>([]);
  const [notifUnread, setNotifUnread] = useState(0);

  // 401 处理
  const handleAuthError = useCallback(() => {
    clearToken();
    onLogout();
    addToast('登录已过期，请重新登录', 'warning');
    navigate('/login', { replace: true });
  }, [addToast, navigate, onLogout]);

  // 聊天房间核心逻辑（抽离到 useChatRooms）
  const chat = useChatRooms({
    onError: (msg, isAuth) => {
      if (isAuth) handleAuthError();
      else addToast(msg, 'error');
    },
    onJoined: (room) => addToast(`已加入「${room.name}」`, 'success'),
    onLeft: (room) => addToast(`已退出「${room.name}」`, 'success'),
    onRecalled: () => addToast('消息已撤回', 'success'),
  });

  // 更新指示条位置：指示条相对 aside（position:relative）定位，
  // top = 按钮相对 aside 顶部的偏移，使其与当前选中按钮垂直居中对齐。
  // 用 getBoundingClientRect 差值（按钮 top - aside top），避免 offsetTop 祖先定位问题。
  useEffect(() => {
    requestAnimationFrame(() => {
      const btn = categoryBtnRefs.current.get(category);
      if (!btn) return;
      // 向上找 aside（relative 定位的侧栏容器）作为参照
      const aside = btn.closest('aside');
      if (!aside) return;
      const asideRect = aside.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      // 指示条顶对齐按钮顶；高度 = 按钮实际高度（含 padding，随 showLabels 变化）
      setIndicatorTop(btnRect.top - asideRect.top);
      setIndicatorHeight(btn.clientHeight);
    });
  }, [category, showLabels]);

  // 转发
  const handleForward = useCallback((msg: ChatMessage) => {
    setForwardMsg(msg);
    conversationApi.list().then(setConversations).catch(() => {});
  }, []);

  // 举报
  const handleReport = useCallback((msg: ChatMessage) => {
    setReportMsg(msg);
  }, []);

  // 收集被举报消息的前后各 5 条作为 evidence（供反馈页附带）
  const collectEvidence = useCallback((msg: ChatMessage) => {
    const msgs = chat.messages;
    const idx = msgs.findIndex((m) => m.id === msg.id);
    const from = Math.max(0, idx - 5);
    const to = Math.min(msgs.length, idx + 6);
    return msgs.slice(from, to).map((m) => ({
      id: m.id,
      username: m.username,
      content: m.content.slice(0, 100),
      create_time_fmt: m.create_time_fmt,
      is_self: m.is_self,
    }));
  }, [chat.messages]);

  // 确认转发
  const handleConfirmForward = useCallback(async (target: { type: 'room' | 'private'; id: number; name: string }) => {
    if (!forwardMsg) return;
    setForwarding(true);
    try {
      const content = `【转发】${forwardMsg.content}`;
      if (target.type === 'room') {
        await messageApi.send(target.id, { content, type: forwardMsg.type });
      } else {
        await conversationApi.send(target.id, { content, type: forwardMsg.type });
      }
      addToast(`已转发到 ${target.name}`, 'success');
      setForwardMsg(null);
    } catch (err) {
      addToast(err instanceof Error ? err.message : '转发失败', 'error');
    } finally {
      setForwarding(false);
    }
  }, [forwardMsg, addToast]);

  // 确认举报
  const handleConfirmReport = useCallback(async (reason: string) => {
    if (!reportMsg || !chat.activeRoom) return;
    setReporting(true);
    try {
      await messageApi.report(chat.activeRoom.id, reportMsg.id, reason);
      addToast('举报已提交', 'success');
      setReportMsg(null);
    } catch (err) {
      addToast(err instanceof Error ? err.message : '举报失败', 'error');
    } finally {
      setReporting(false);
    }
  }, [reportMsg, chat.activeRoom, addToast]);

  // 私聊相关
  const handleOpenConversation = useCallback((userId: number) => {
    setPrivateTarget(userId);
    setShowPrivate(true);
    setCategory('recent');
    chat.setActiveRoom(null);
    setMobileSidebar(null);
    if (isMobile) setMobileView('private');
  }, [isMobile, chat, setMobileView]);

  // 点开会话（侧栏「最近」列表入口）：进入 + 立即清未读徽标（已读持久化走 PrivateChatView
  // 上报的 handleOpenConvIdChange，此处只做视图切换）
  const openPrivateConv = useCallback((conv: Conversation) => {
    setShowPrivate(false);
    setPrivateTarget(null);
    chat.setActiveRoom(null);
    setActiveGroup(null);
    setActiveConv(conv);
    setMobileSidebar(null);
    if (isMobile) setMobileView('private');
  }, [isMobile, chat, setMobileView]);

  const handleClearPrivateTarget = useCallback(() => {
    setPrivateTarget(null);
  }, []);

  const handleClosePrivate = useCallback(() => {
    setShowPrivate(false);
    setPrivateTarget(null);
    if (!isNarrow) setRightCollapsed(false);
    // 移动端：退出聊天视图
    if (isMobile) setMobileView('list');
  }, [isMobile, isNarrow, setMobileView]);

  // 通知中心
  const refreshUnread = useCallback(() => {
    socialApi.unreadCount().then((r) => setNotifUnread(r.unread)).catch(() => {});
  }, []);

  const openNotifications = useCallback(() => {
    setNotifOpen((v) => !v);
    if (!notifOpen) {
      socialApi.notifications().then((r) => setNotifList(r)).catch(() => {});
      socialApi.markRead().then(() => setNotifUnread(0)).catch(() => {});
    }
  }, [notifOpen]);

  // 拉黑用户
  const handleBlock = useCallback(async (userId: number, username: string) => {
    try {
      const r = await socialApi.block(userId);
      addToast(`已拉黑 ${r.username || username}`, 'success');
    } catch (err) {
      addToast(err instanceof Error ? err.message : '操作失败', 'error');
    }
  }, [addToast]);

  // 退出登录
  const handleLogout = () => {
    clearToken();
    onLogout();
    addToast('已退出登录', 'info');
    navigate('/');
  };

  // 定期刷新
  useEffect(() => {
    refreshConversations();
    refreshUnread();
  }, [refreshConversations, refreshUnread]);

  useEffect(() => {
    const t = setInterval(() => {
      chat.loadRooms();
      refreshConversations();
      if (chat.activeRoom) chat.loadMembers(chat.activeRoom.id);
      refreshUnread();
    }, REFRESH_INTERVAL);
    return () => clearInterval(t);
  }, [chat, refreshConversations, refreshUnread]);

  const handleSidebarClick = useCallback((k: SidebarCategory) => {
    if (k === 'confession') navigate('/confessions');
    else if (k === 'bottle') navigate('/bottles');
    else if (k === 'points') navigate('/points');
    else if (k === 'extensions') navigate('/ai');
    else if (k === 'plugins') navigate('/plugins');
    else if (k === 'news') navigate('/news');
    else if (k === 'moments') navigate('/moments');
    else if (k === 'english') navigate('/english');
    else {
      setCategory(k);
      if (isMobile) {
        // 移动端：根据 category 映射到对应底部 Tab
        setMobileActiveTab(k === 'rooms' ? 'rooms' : k === 'groups' ? 'groups' : k === 'contacts' ? 'contacts' : 'arcle');
        setMobileView('list');
      }
    }
  }, [navigate, isMobile, setMobileView]);

  // 移动端返回按钮
  const handleMobileBack = useCallback(() => {
    setMobileView('list');
    setMobileSidebar(null);
  }, [setMobileView]);

  const {
    rooms, roomsLoading, activeRoom, setActiveRoom,
    messages, messagesLoading, hasMore, members, membersLoading,
    sending, replyTo, setReplyTo,
    loadMore, handleJoinRoom, handleLeaveRoom, handleSend,
    handleMention, handleReact, handleReply,
    insertTextRef,
  } = chat;

  // PWA 系统通知深链：点击 SW 通知后页面落到 /chat?user|room|group=<id>，
  // 消费参数打开对应会话，随后清参（replace）防止回退重复触发。
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const userId = searchParams.get('user');
    const roomId = searchParams.get('room');
    const groupId = searchParams.get('group');
    if (!userId && !roomId && !groupId) return;
    const clear = () => setSearchParams({}, { replace: true });
    if (userId) {
      const id = parseInt(userId, 10) || 0;
      if (id > 0) handleOpenConversation(id);
      clear();
      return;
    }
    if (roomId) {
      // 房间列表未加载完时不消费：依赖变化（rooms/roomsLoading）后本 effect 重跑
      if (roomsLoading) return;
      const target = rooms.find((r) => String(r.id) === roomId);
      if (target) {
        setShowPrivate(false);
        setPrivateTarget(null);
        setActiveConv(null);
        setActiveGroup(null);
        handleJoinRoom(target);
        if (isMobile) { setMobileView('room'); setMobileSidebar(null); }
      }
      clear();
      return;
    }
    if (groupId) {
      const id = parseInt(groupId, 10) || 0;
      if (id > 0) {
        groupApi.detail(id).then((g) => {
          if (!g) return;
          setActiveRoom(null);
          setActiveConv(null);
          setShowPrivate(false);
          setPrivateTarget(null);
          setActiveGroup(g);
          if (isMobile) setMobileSidebar(null);
        }).catch(() => {}).finally(clear);
      } else {
        clear();
      }
    }
  }, [searchParams, rooms, roomsLoading]);

  // 包装 handleSend：成功插入后递增 scrollSignal，强制贴底（避免发送后停在中途）
  const wrappedHandleSend = useCallback((content: string, type: string) => {
    return handleSend(content, type, () => setScrollSignal((s) => s + 1));
  }, [handleSend]);

  return (
    <div className="h-screen flex flex-col overflow-hidden" style={{ background: 'var(--color-bg-page)' }}>
      {/* 顶部导航 */}
      <header
        className="flex items-center justify-between px-4 py-3 border-b"
        style={{ background: 'var(--color-card)', borderColor: 'var(--color-divider)' }}
      >
        <div className="flex items-center gap-3">
          {isMobile && mobileView !== 'list' ? (
            <button
              className="md:hidden btn btn-sm p-2"
              onClick={handleMobileBack}
              style={{ minHeight: 44, minWidth: 44 }}
            >
              <ArrowLeft size={18} />
            </button>
          ) : null}
          <div className="flex items-center gap-2">
            <div
              className="w-8 h-8 rounded-sm flex items-center justify-center flex-shrink-0"
              style={{ background: 'var(--color-primary)' }}
            >
              <MessagesSquare size={16} color="#fff" strokeWidth={2.5} />
            </div>
            <span className="font-bold text-base hidden sm:block" style={{ color: 'var(--color-text)' }}>
              ARCLE Chat
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* 通知中心 */}
          <div className="relative">
            <button
              onClick={openNotifications}
              className="btn btn-sm p-2"
              title="通知中心"
              style={{ minHeight: 36, minWidth: 36, position: 'relative' }}
            >
              <Bell size={16} />
              {notifUnread > 0 && (
                <span
                  className="absolute flex items-center justify-center text-[10px] text-white"
                  style={{ top: -4, right: -4, minWidth: 16, height: 16, borderRadius: 9999, background: 'var(--color-error)', padding: '0 3px' }}
                >
                  {notifUnread > 99 ? '99+' : notifUnread}
                </span>
              )}
            </button>
            {notifOpen && (
              <div
                className="fixed top-12 right-3 w-80 max-h-96 flex flex-col shadow-[var(--shadow-lg)]"
                style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderRadius: 'var(--app-radius)', zIndex: 80 }}
              >
                <div className="px-3 py-2 border-b flex items-center justify-between flex-shrink-0" style={{ borderColor: 'var(--color-divider)' }}>
                  <span className="text-sm font-medium" style={{ color: 'var(--color-text)' }}>通知中心</span>
                  <button onClick={() => setNotifOpen(false)} className="text-xs" style={{ color: 'var(--color-text-muted)' }}>关闭</button>
                </div>
                <div className="flex-1 overflow-y-auto">
                {notifList.length === 0 ? (
                  <p className="text-xs text-center py-6" style={{ color: 'var(--color-text-muted)' }}>暂无通知</p>
                ) : (
                  notifList.map((n) => (
                    <div key={n.id} className="px-3 py-2.5 border-b last:border-b-0 flex gap-2" style={{ borderColor: 'var(--color-divider)' }}>
                      <span style={{ color: 'var(--color-primary)' }}>{n.type === 'follow' ? '👤' : n.type === 'gift' ? '🎁' : '📢'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs leading-5" style={{ color: 'var(--color-text)' }}>{n.content}</p>
                        <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>{n.create_time_fmt}</p>
                      </div>
                      {!n.is_read && <span className="w-2 h-2 rounded-full flex-shrink-0 mt-1" style={{ background: 'var(--color-error)' }} />}
                    </div>
                  ))
                )}
                </div>
              </div>
            )}
          </div>
          {((currentUser as any)?.role === 'admin' || (currentUser as any)?.role === 'super_admin') && (
            <button
              onClick={() => navigate('/admin/dashboard')}
              className="btn btn-sm"
              style={{ color: 'var(--color-primary)', background: 'var(--color-primary-light)', borderRadius: 3, padding: '6px 12px' }}
            >
              <ShieldCheck size={14} />
              <span className="hidden sm:inline ml-1">管理</span>
            </button>
          )}
          <div
            className="flex items-center gap-2 px-3 py-1.5"
            style={{ border: '1px solid var(--color-border-light)', background: 'var(--color-card-alt)' }}
          >
            <Avatar
              username={currentUser.username}
              avatar={currentUser.avatar}
              size={28}
              online
              onClick={() => navigate(`/profile/${encodeURIComponent(currentUser.username || '')}`)}
            />
            <span className="text-sm hidden sm:inline" style={{ color: 'var(--color-text-secondary)' }}>
              {currentUser.username}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="btn btn-sm"
            style={{ borderRadius: 3, padding: '6px 12px', borderColor: 'var(--color-error)', color: 'var(--color-error)', background: 'rgba(248,113,113,0.08)' }}
          >
            <LogOut size={14} />
            <span className="hidden sm:inline ml-1">退出</span>
          </button>
        </div>
      </header>

      {/* 主体布局 */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* 左侧边栏（桌面端显示竖排导航 + 分类列表；移动端隐藏整个 aside，列表改由主区渲染） */}
        <aside
          className={`border-r flex flex-shrink-0 transition-all duration-200 ease-out md:relative md:z-10 overflow-hidden ${
            isMobile
              ? 'hidden'
              : `w-64 md:w-14 ${leftCollapsed ? 'md:w-14' : showLabels ? 'md:w-[360px]' : 'md:w-64'}`
          }`}
          style={{ borderColor: 'var(--color-divider)', background: 'var(--color-card)' }}
        >
          {!isMobile && (
            <ChatSidebarNav
              category={category}
              showLabels={showLabels}
              indicatorTop={indicatorTop}
              indicatorHeight={indicatorHeight}
              categoryBtnRefs={categoryBtnRefs}
              onCategoryClick={handleSidebarClick}
              onToggleLabels={() => setShowLabels((v) => !v)}
              onNavigateToProfile={() => navigate(`/profile/${encodeURIComponent(currentUser.username || '')}`)}
              onOpenSettings={() => setShowSettings(true)}
              onOpenGuide={() => setShowGuide(true)}
              onOpenMbti={() => navigate('/mbti')}
            />
          )}

          <div
            className={`flex-1 flex flex-col overflow-hidden transition-[width] duration-200 relative ${
              leftCollapsed ? 'md:w-0 md:overflow-hidden md:opacity-0 md:pointer-events-none' : 'md:opacity-100 md:min-w-[200px]'
            } ${isMobile ? 'hidden' : leftCollapsed ? 'md:w-0 md:overflow-hidden md:opacity-0 md:pointer-events-none' : 'md:opacity-100 md:min-w-[200px]'}`}
            style={leftCollapsed ? { width: 0, minWidth: 0 } : undefined}
            data-sidebar-col
          >
            {showPrivate ? null : category === 'recent' ? (
              <ChatSidebarContent
                category={category}
                rooms={rooms}
                conversations={conversations}
                activeRoomId={activeRoom?.id ?? null}
                activeConvId={activeConv?.id ?? null}
                roomsLoading={roomsLoading}
                onSelectRoom={(room) => { setShowPrivate(false); setPrivateTarget(null); setActiveConv(null); setActiveGroup(null); handleJoinRoom(room); if (isMobile) { setMobileView('room'); setMobileSidebar(null); } }}
                onSelectConv={openPrivateConv}
                onCreateRoom={() => setShowCreateModal(true)}
                onOpenRoomSettings={() => setShowRoomSettings(true)}
                onOpenConversation={handleOpenConversation}
                onNavigate={navigate}
              />
            ) : category === 'rooms' ? (
              <ChatSidebarContent
                category={category}
                rooms={rooms}
                conversations={conversations}
                activeRoomId={activeRoom?.id ?? null}
                activeConvId={activeConv?.id ?? null}
                roomsLoading={roomsLoading}
                onSelectRoom={(room) => { setShowPrivate(false); setPrivateTarget(null); setActiveConv(null); setActiveGroup(null); handleJoinRoom(room); if (isMobile) { setMobileView('room'); setMobileSidebar(null); } }}
                onSelectConv={() => {}}
                onCreateRoom={() => setShowCreateModal(true)}
                onOpenRoomSettings={() => setShowRoomSettings(true)}
                onOpenConversation={() => {}}
                onNavigate={navigate}
              />
            ) : category === 'contacts' ? (
              <ChatSidebarContent
                category={category}
                rooms={[]}
                conversations={[]}
                activeRoomId={null}
                activeConvId={null}
                roomsLoading={false}
                onSelectRoom={() => {}}
                onSelectConv={() => {}}
                onCreateRoom={() => {}}
                onOpenRoomSettings={() => {}}
                onOpenConversation={handleOpenConversation}
                onNavigate={navigate}
              />
            ) : (
              <ChatSidebarContent
                category={category}
                rooms={[]}
                conversations={[]}
                activeRoomId={null}
                activeConvId={null}
                roomsLoading={false}
                onSelectRoom={() => {}}
                onSelectConv={() => {}}
                onCreateRoom={() => {}}
                onOpenRoomSettings={() => {}}
                onOpenConversation={() => {}}
                onNavigate={navigate}
                activeGroupId={activeGroup?.id ?? null}
                onSelectGroup={(g: GroupInfo) => { setActiveRoom(null); setActiveConv(null); setShowPrivate(false); setPrivateTarget(null); setActiveGroup(g); if (isMobile) setMobileSidebar(null); }}
                onGroupsChanged={() => setGroupListKey((k) => k + 1)}
              />
            )}
          </div>
        </aside>

        {/* 中间内容区（底部 TabBar 已改为文档流内占位，无需再预留 padding） */}
        <main className="flex-1 flex flex-col min-w-0" style={{ background: 'var(--color-bg)' }}>
          {isMobile ? (
            activeGroup ? (
              <GroupChatView
                group={activeGroup}
                currentUserId={currentUser.id}
                onBack={() => setActiveGroup(null)}
                onGroupUpdated={() => setGroupListKey((k) => k + 1)}
                onToast={(m) => addToast(m)}
              />
            ) : mobileView === 'room' && activeRoom ? (
              <RoomChatView
                activeRoom={activeRoom}
                messages={messages}
                messagesLoading={messagesLoading}
                hasMore={hasMore}
                members={members}
                membersLoading={membersLoading}
                sending={sending}
                rightCollapsed={false}
                mobileSidebar={mobileSidebar}
                replyTo={replyTo}
                forwardMsg={forwardMsg}
                reportMsg={reportMsg}
                forwarding={forwarding}
                reporting={reporting}
                currentUserId={currentUser.id}
                insertTextRef={insertTextRef}
                onToggleRight={() => {}}
                onMobileMembers={() => setMobileSidebar((prev) => prev === 'members' ? null : 'members')}
                onLeaveRoom={() => { handleLeaveRoom(); setMobileView('list'); }}
                onLoadMore={loadMore}
                scrollSignal={scrollSignal}
                onSend={wrappedHandleSend}
                onMention={handleMention}
                onReact={handleReact}
                onReply={handleReply}
                onForward={handleForward}
                onReport={handleReport}
                onCancelReply={() => setReplyTo(null)}
                onConfirmForward={handleConfirmForward}
                onConfirmReport={handleConfirmReport}
                onViewProfile={(username) => navigate(`/profile/${encodeURIComponent(username.trim())}`)}
                onOpenMemberProfile={(username) => navigate(`/profile/${encodeURIComponent(username.trim())}`)}
                onRecall={chat.handleRecall}
                onDice={chat.handleDice}
                onBlock={handleBlock}
                onOpenRoomSettings={() => setShowRoomSettings(true)}
              />
            ) : mobileView === 'private' || showPrivate ? (
              <PrivateChatView
                targetUserId={privateTarget}
                activeConv={activeConv}
                onClearTarget={handleClearPrivateTarget}
                onBack={handleMobileBack}
                onMessageSent={refreshConversations}
                liveMsgs={livePrivBatch}
                listConversations={conversations}
                onOpenConvIdChange={handleOpenConvIdChange}
                currentUserId={currentUser.id}
              />
            ) : (
              <div className="flex-1 min-h-0 overflow-hidden">
                {category === 'recent' ? (
                  <ChatSidebarContent
                    category={category}
                    rooms={rooms}
                    conversations={conversations}
                    activeRoomId={activeRoom?.id ?? null}
                    activeConvId={activeConv?.id ?? null}
                    roomsLoading={roomsLoading}
                    onSelectRoom={(room) => { setShowPrivate(false); setPrivateTarget(null); setActiveConv(null); setActiveGroup(null); handleJoinRoom(room); if (isMobile) { setMobileView('room'); setMobileSidebar(null); } }}
                    onSelectConv={openPrivateConv}
                    onCreateRoom={() => setShowCreateModal(true)}
                    onOpenRoomSettings={() => setShowRoomSettings(true)}
                    onOpenConversation={handleOpenConversation}
                    onNavigate={navigate}
                  />
                ) : category === 'rooms' ? (
                  <ChatSidebarContent
                    category={category}
                    rooms={rooms}
                    conversations={conversations}
                    activeRoomId={activeRoom?.id ?? null}
                    activeConvId={activeConv?.id ?? null}
                    roomsLoading={roomsLoading}
                    onSelectRoom={(room) => { setShowPrivate(false); setPrivateTarget(null); setActiveConv(null); setActiveGroup(null); handleJoinRoom(room); if (isMobile) { setMobileView('room'); setMobileSidebar(null); } }}
                    onSelectConv={() => {}}
                    onCreateRoom={() => setShowCreateModal(true)}
                    onOpenRoomSettings={() => setShowRoomSettings(true)}
                    onOpenConversation={() => {}}
                    onNavigate={navigate}
                  />
                ) : category === 'contacts' ? (
                  <ChatSidebarContent
                    category={category}
                    rooms={[]}
                    conversations={[]}
                    activeRoomId={null}
                    activeConvId={null}
                    roomsLoading={false}
                    onSelectRoom={() => {}}
                    onSelectConv={() => {}}
                    onCreateRoom={() => {}}
                    onOpenRoomSettings={() => {}}
                    onOpenConversation={handleOpenConversation}
                    onNavigate={navigate}
                  />
                ) : (
                  <ChatSidebarContent
                    category={category}
                    rooms={[]}
                    conversations={[]}
                    activeRoomId={null}
                    activeConvId={null}
                    roomsLoading={false}
                    onSelectRoom={() => {}}
                    onSelectConv={() => {}}
                    onCreateRoom={() => {}}
                    onOpenRoomSettings={() => {}}
                    onOpenConversation={() => {}}
                    onNavigate={navigate}
                    activeGroupId={null}
                    onSelectGroup={(g: GroupInfo) => { setActiveRoom(null); setActiveConv(null); setShowPrivate(false); setPrivateTarget(null); setActiveGroup(g); if (isMobile) setMobileSidebar(null); }}
                    onGroupsChanged={() => setGroupListKey((k) => k + 1)}
                  />
                )}
              </div>
            )
          ) : (
            <>
              {showPrivate ? (
                <PrivateChatView
                  targetUserId={privateTarget}
                  onClearTarget={handleClearPrivateTarget}
                  onBack={handleClosePrivate}
                  onMessageSent={refreshConversations}
                  liveMsgs={livePrivBatch}
                  listConversations={conversations}
                  onOpenConvIdChange={handleOpenConvIdChange}
                  currentUserId={currentUser.id}
                />
              ) : activeConv ? (
                <PrivateChatView
                  activeConv={activeConv}
                  onBack={() => { setActiveConv(null); setCategory('recent'); }}
                  onMessageSent={refreshConversations}
                  liveMsgs={livePrivBatch}
                  listConversations={conversations}
                  onOpenConvIdChange={handleOpenConvIdChange}
                  currentUserId={currentUser.id}
                />
              ) : activeGroup ? (
                <GroupChatView
                  group={activeGroup}
                  currentUserId={currentUser.id}
                  onBack={() => setActiveGroup(null)}
                  onGroupUpdated={() => setGroupListKey((k) => k + 1)}
                  onToast={(m) => addToast(m)}
                />
              ) : activeRoom ? (
                <RoomChatView
                  activeRoom={activeRoom}
                  messages={messages}
                  messagesLoading={messagesLoading}
                  hasMore={hasMore}
                  members={members}
                  membersLoading={membersLoading}
                  sending={sending}
                  rightCollapsed={rightCollapsed}
                  mobileSidebar={mobileSidebar}
                  replyTo={replyTo}
                  forwardMsg={forwardMsg}
                  reportMsg={reportMsg}
                  forwarding={forwarding}
                  reporting={reporting}
                  currentUserId={currentUser.id}
                  insertTextRef={insertTextRef}
                  onToggleRight={() => setRightCollapsed((v) => !v)}
                  onMobileMembers={() => {
                    if (mobileSidebar === 'members') { setMobileSidebar(null); setRightCollapsed(false); }
                    else { setMobileSidebar('members'); setRightCollapsed(true); }
                  }}
                  onLeaveRoom={handleLeaveRoom}
                  onLoadMore={loadMore}
                  scrollSignal={scrollSignal}
                  onSend={wrappedHandleSend}
                  onMention={handleMention}
                  onReact={handleReact}
                  onReply={handleReply}
                  onForward={handleForward}
                  onReport={handleReport}
                  onCancelReply={() => setReplyTo(null)}
                  onConfirmForward={handleConfirmForward}
                  onConfirmReport={handleConfirmReport}
                  onViewProfile={(username) => navigate(`/profile/${encodeURIComponent(username.trim())}`)}
                  onOpenMemberProfile={(username) => navigate(`/profile/${encodeURIComponent(username.trim())}`)}
                  onRecall={chat.handleRecall}
                  onDice={chat.handleDice}
                  onBlock={handleBlock}
                  onOpenRoomSettings={() => setShowRoomSettings(true)}
                />
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center" style={{ color: 'var(--color-text-muted)' }}>
                  <div className="text-center">
                    <div className="w-16 h-16 mx-auto mb-4 rounded-sm flex items-center justify-center" style={{ background: 'var(--color-primary-light)' }}>
                      <MessagesSquare size={32} style={{ color: 'var(--color-primary)' }} />
                    </div>
                    <p className="text-base font-medium mb-2" style={{ color: 'var(--color-text-secondary)' }}>选择聊天室开始对话</p>
                    <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>从左侧列表选择聊天室、群聊或私聊会话</p>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* 移动端底部 5-Tab 导航（弧光/聊天室/群聊/通讯录/更多） */}
      {isMobile && (
        <MobileTabBar
          activeTab={mobileActiveTab}
          arcleBadge={notifUnread}
          onArcle={() => {
            setMobileActiveTab('arcle');
            setCategory('recent');
            setMobileView('list');
          }}
          onRooms={() => {
            setMobileActiveTab('rooms');
            setCategory('rooms');
            setMobileView('list');
          }}
          onGroups={() => {
            setMobileActiveTab('groups');
            setCategory('groups');
            setMobileView('list');
          }}
          onContacts={() => {
            setMobileActiveTab('contacts');
            setCategory('contacts');
            setMobileView('list');
          }}
          onMoreToggle={() => {
            setMobileActiveTab((prev) => (prev === 'more' ? 'arcle' : 'more'));
          }}
          onNavigateToConfession={() => navigate('/confessions')}
          onNavigateToBottle={() => navigate('/bottles')}
          onNavigateToMoments={() => navigate('/moments')}
          onNavigateToPoints={() => navigate('/points')}
          onNavigateToAi={() => navigate('/ai')}
          onNavigateToPlugins={() => navigate('/plugins')}
          onNavigateToNews={() => navigate('/news')}
          onNavigateToEnglish={() => navigate('/english')}
          onNewRoom={() => setShowCreateModal(true)}
          onNavigateToProfile={() => navigate(`/profile/${encodeURIComponent(currentUser.username || '')}`)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenGuide={() => setShowGuide(true)}
          onLogout={handleLogout}
        />
      )}

      {/* 弹窗 */}
      <CreateRoomModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={(room) => { handleJoinRoom(room); }}
      />
      <SettingsModal open={showSettings} onClose={() => setShowSettings(false)} user={currentUser} onUserUpdate={setCurrentUser} />
      <RoomSettingsModal open={showRoomSettings} room={activeRoom} currentUserId={currentUser.id} onClose={() => setShowRoomSettings(false)} onRoomUpdated={chat.handleRoomUpdated} onMembersChanged={chat.handleMembersChanged} />
      <ForwardDialog open={!!forwardMsg} rooms={rooms.filter((r) => r.joined)} conversations={conversations} onClose={() => setForwardMsg(null)} onForward={handleConfirmForward} forwarding={forwarding} />
      <ReportDialog open={!!reportMsg} onClose={() => setReportMsg(null)} onConfirm={handleConfirmReport} submitting={reporting}
        feedbackJump={reportMsg ? { targetUser: reportMsg.username, context: collectEvidence(reportMsg) } : undefined}
      />

      {/* PWA 安装提示 */}
      <InstallPrompt variant="topbar" />

      {/* 新手指导 */}
      <BeginnerGuide open={showGuide} onClose={() => setShowGuide(false)} />
    </div>
  );
}
