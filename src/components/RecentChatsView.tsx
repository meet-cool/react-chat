import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, Hash, X } from 'lucide-react';
import type { Room } from '../types';
import type { Conversation } from '../types';
import { Avatar } from './Avatar';
import { HashAvatar } from './HashAvatar';
import { convSortApi, type ConvSortItem } from '../lib/api';
import { useApp } from '../lib/AppContext';

interface RecentChatItem {
  type: 'room' | 'private';
  id: number;
  name: string;
  subtitle: string;
  lastTime: number;
  avatar?: string;
  unread?: number;
  /** conv_sort 行键（与后端约定一致）：房间 `r:<room_id>` / 私聊 `p:<peer_uid>` */
  convKey: string;
}

interface RecentChatsViewProps {
  rooms: Room[];
  conversations: Conversation[];
  activeRoomId: number | null;
  activeConvId: number | null;
  onSelectRoom: (room: Room) => void;
  onSelectConv: (conv: Conversation) => void;
  loading?: boolean;
  /** 移动端全屏展开时关闭侧边栏 */
  onClose?: () => void;
}

export function RecentChatsView({
  rooms,
  conversations,
  activeRoomId,
  activeConvId,
  onSelectRoom,
  onSelectConv,
  loading,
  onClose,
}: RecentChatsViewProps) {
  const { addToast } = useApp();
  const [keyword, setKeyword] = useState('');
  // 桌面端「最近聊天」是常驻侧栏，不需要标题栏 + × 关闭按钮（仅移动端抽屉需要）
  const isMobile = typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches;

  // ===== 自定义排序（持久化到后端 conv_sort 表） =====
  // manualOrder = 当前展示顺序的 convKey 全量序列；空数组 = 默认按最后活动时间排序
  const [manualOrder, setManualOrder] = useState<string[]>([]);
  // 最近一次已尝试保存的序列（500ms 防抖窗口的最新值）
  const latestOrderRef = useRef<string[]>([]);
  // 最近一次成功持久化的序列（保存失败时 UI 回滚目标）
  const savedOrderRef = useRef<string[]>([]);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 原生 HTML5 drag & drop 状态（桌面）
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);

  // 列表数据就绪后读取用户已保存的顺序：
  // 已排序项按 sort_pos 升序在前，未排序项保持默认相对顺序在后（应用见 displayItems）
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await convSortApi.convSortGet();
        if (cancelled) return;
        const keys: string[] = (res?.items ?? []).map((it: ConvSortItem) => it.conv_key);
        savedOrderRef.current = keys;
        latestOrderRef.current = keys;
        setManualOrder(keys);
      } catch {
        // 读取失败降级为默认顺序，不打扰用户
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 用户重排后 500ms 防抖全量保存；成功静默打一次「顺序已保存」，失败回滚 UI 顺序 + 错误 toast
  const scheduleSave = (order: string[]) => {
    latestOrderRef.current = order;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const keys = latestOrderRef.current;
      try {
        await convSortApi.convSortPost(keys);
        savedOrderRef.current = keys;
        addToast('顺序已保存', 'success');
      } catch {
        addToast('排序保存失败，已恢复原顺序', 'error');
        latestOrderRef.current = savedOrderRef.current;
        setManualOrder(savedOrderRef.current);
      }
    }, 500);
  };

  // 卸载时清掉未触发的防抖定时器
  useEffect(
    () => () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    },
    []
  );

  // 合并房间和私聊为最近聊天列表（默认顺序 = 按最后活动时间倒序）
  const defaultItems: RecentChatItem[] = (() => {
    const result: RecentChatItem[] = [];

    // 加入的聊天室
    for (const room of rooms) {
      if (!room.joined) continue;
      result.push({
        type: 'room',
        id: room.id,
        name: room.name,
        subtitle: `${room.member_count ?? 0} 成员`,
        lastTime: room.create_time,
        convKey: `r:${room.id}`,
      });
    }

    //私聊会话（行键用对方 uid，与后端 conv_key 约定一致）
    for (const conv of conversations) {
      result.push({
        type: 'private',
        id: conv.id,
        name: conv.other_username,
        subtitle: conv.last_message?.slice(0, 30) || '无消息',
        lastTime: conv.last_message_time ?? 0,
        avatar: conv.other_avatar,
        unread: conv.unread ?? 0,
        convKey: `p:${conv.other_id}`,
      });
    }

    // 按最后活动时间排序
    result.sort((a, b) => b.lastTime - a.lastTime);
    return result;
  })();

  // 展示顺序：有自定义顺序时——已排序项按 sort_pos 升序在前，未排序项保持默认相对顺序在后
  const displayItems: RecentChatItem[] = (() => {
    if (manualOrder.length === 0) return defaultItems;
    const pos = new Map<string, number>(manualOrder.map((k, i) => [k, i]));
    return defaultItems.slice().sort((a, b) => {
      const pa = pos.get(a.convKey) ?? Number.POSITIVE_INFINITY;
      const pb = pos.get(b.convKey) ?? Number.POSITIVE_INFINITY;
      if (pa === pb) return 0;
      return pa < pb ? -1 : 1;
    });
  })();

  const keyIndex = new Map<string, number>(displayItems.map((it, i) => [it.convKey, i]));

  // 搜索过滤（搜索态禁用拖拽/上下移，避免打乱自定义顺序）
  const canReorder = keyword === '';
  const filtered = canReorder
    ? displayItems
    : displayItems.filter((item) => item.name.toLowerCase().includes(keyword.toLowerCase()));

  // 拖拽落点：把 moveKey 移到 beforeKey 之前（基于全量展示序列重排）
  const applyReorder = (moveKey: string, beforeKey: string | null) => {
    if (!canReorder || !moveKey) return;
    const seq = displayItems.map((it) => it.convKey);
    if (!seq.includes(moveKey)) return;
    const rest = seq.filter((k) => k !== moveKey);
    let idx = beforeKey ? rest.indexOf(beforeKey) : rest.length;
    if (idx < 0) idx = rest.length;
    rest.splice(idx, 0, moveKey);
    setManualOrder(rest);
    scheduleSave(rest);
  };

  // 移动端上移/下移：与相邻项交换位置
  const nudge = (key: string, dir: -1 | 1) => {
    if (!canReorder) return;
    const seq = displayItems.map((it) => it.convKey);
    const i = seq.indexOf(key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= seq.length) return;
    const next = seq.slice();
    [next[i], next[j]] = [next[j], next[i]];
    setManualOrder(next);
    scheduleSave(next);
  };

  if (loading) {
    return (
      <div
        className="flex items-center justify-center h-full"
        style={{ color: 'var(--color-text-muted)' }}
      >
        加载中...
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full" style={{ background: 'var(--color-card)' }}>
      {/* 移动端顶部栏：标题 + 关闭按钮（桌面端常驻侧栏不显示） */}
      {onClose && isMobile && (
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--color-divider)' }}>
          <span className="font-semibold text-sm" style={{ color: 'var(--color-text)' }}>最近聊天</span>
          <button
            onClick={onClose}
            className="btn btn-sm p-2"
            style={{ minHeight: 36, minWidth: 36 }}
            aria-label="收起"
          >
            <X size={18} />
          </button>
        </div>
      )}
      {/* 搜索框 */}
      <div className="p-3 border-b" style={{ borderColor: 'var(--color-divider)' }}>
        <div className="relative">
          <Hash
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: 'var(--color-text-muted)' }}
          />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="搜索聊天..."
            style={{
              width: '100%',
              paddingLeft: 32,
              paddingRight: 12,
              paddingTop: 8,
              paddingBottom: 8,
              fontSize: 13,
              background: 'var(--color-bg-page)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text)',
              borderRadius: '3px',
              outline: 'none',
            }}
          />
        </div>
      </div>

      {/* 列表 */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div
            className="flex flex-col items-center justify-center h-full gap-2"
            style={{ color: 'var(--color-text-muted)' }}
          >
            <p className="text-sm">无匹配结果</p>
          </div>
        ) : (
          filtered.map((item) => {
            const isActive =
              (item.type === 'room' && item.id === activeRoomId) ||
              (item.type === 'private' && item.id === activeConvId);
            const idx = keyIndex.get(item.convKey) ?? 0;
            const isDragTarget =
              canReorder && overKey === item.convKey && dragKey !== null && dragKey !== item.convKey;

            return (
              <div
                key={`${item.type}-${item.id}`}
                draggable={canReorder && !isMobile}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', item.convKey);
                  setDragKey(item.convKey);
                }}
                onDragOver={(e) => {
                  if (!dragKey || dragKey === item.convKey) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  setOverKey(item.convKey);
                }}
                onDragLeave={() => {
                  if (overKey === item.convKey) setOverKey(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragKey ?? e.dataTransfer.getData('text/plain');
                  setDragKey(null);
                  setOverKey(null);
                  if (from && from !== item.convKey) applyReorder(from, item.convKey);
                }}
                onDragEnd={() => {
                  setDragKey(null);
                  setOverKey(null);
                }}
                className="w-full"
                style={{
                  borderTop: isDragTarget ? '2px solid var(--color-primary)' : '2px solid transparent',
                  transition: 'border-color 0.2s ease',
                }}
              >
                <button
                  onClick={() => {
                    if (item.type === 'room') {
                      const room = rooms.find((r) => r.id === item.id);
                      if (room) onSelectRoom(room);
                    } else {
                      const conv = conversations.find((c) => c.id === item.id);
                      if (conv) onSelectConv(conv);
                    }
                  }}
                  className={`group flex-1 min-w-0 flex items-center gap-3 px-4 py-2 transition-colors ${
                    !isActive ? 'hover:bg-[var(--color-hover-bg)]' : ''
                  }`}
                  style={{
                    // 非激活行不设内联背景：交给全局 button 底色（与列表卡片同色）+ hover 类做 background-color 过渡
                    background: isActive ? 'var(--color-primary-light)' : undefined,
                    border: 'none',
                    borderLeft: isActive ? '3px solid var(--color-primary)' : '3px solid transparent',
                  }}
                >
                  {/* 桌面端拖拽把手：仅 hover 该行时淡显（opacity 0→0.5），常态不抢戏 */}
                  {canReorder && (
                    <span
                      className="hidden md:flex md:items-center md:justify-center flex-shrink-0 cursor-grab opacity-0 group-hover:opacity-50 transition-opacity"
                      style={{ width: 14, color: 'var(--color-text-light)' }}
                      aria-hidden
                    >
                      <GripVertical size={14} />
                    </span>
                  )}

                  {/* 头像/图标：房间用哈希头像（与房间列表一致），私聊用用户头像 */}
                  {item.type === 'private' ? (
                    <Avatar username={item.name} avatar={item.avatar} size={40} />
                  ) : (
                    <HashAvatar seed={`room:${item.id}:${item.name}`} size={40} title={item.name} />
                  )}

                  {/* 内容 */}
                  <div className="flex-1 min-w-0 text-left">
                    <div className="flex items-center gap-2">
                      <span
                        className="text-sm font-medium truncate"
                        style={{ color: 'var(--color-text)' }}
                      >
                        {item.name}
                      </span>
                      {item.type === 'private' && item.unread ? (
                        <span
                          className="text-xs px-1.5 py-0.5"
                          style={{
                            background: 'var(--color-primary)',
                            color: '#fff',
                            borderRadius: '3px',
                          }}
                        >
                          {item.unread}
                        </span>
                      ) : null}
                    </div>
                    <p
                      className="text-xs truncate mt-0.5"
                      style={{ color: 'var(--color-text-muted)' }}
                    >
                      {item.subtitle}
                    </p>
                  </div>

                  {/* 时间（右对齐，次要信息用浅一档文字色） */}
                  {item.lastTime > 0 && (
                    <span
                      className="text-xs flex-shrink-0"
                      style={{ color: 'var(--color-text-light)' }}
                    >
                      {formatTime(item.lastTime)}
                    </span>
                  )}
                </button>

                {/* 移动端上移/下移（44px 触摸区；桌面端隐藏；图标弱化不抢戏） */}
                {canReorder && (
                  <div className="md:hidden flex items-center flex-shrink-0 pr-2" style={{ height: 44 }}>
                    <button
                      type="button"
                      aria-label="上移"
                      disabled={idx <= 0}
                      onClick={() => nudge(item.convKey, -1)}
                      className="flex items-center justify-center"
                      style={{
                        width: 28,
                        height: 44,
                        padding: 0,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--color-text-light)',
                        opacity: idx <= 0 ? 0.4 : 1,
                        pointerEvents: idx <= 0 ? 'none' : 'auto',
                      }}
                    >
                      <ChevronUp size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label="下移"
                      disabled={idx >= filtered.length - 1}
                      onClick={() => nudge(item.convKey, 1)}
                      className="flex items-center justify-center"
                      style={{
                        width: 28,
                        height: 44,
                        padding: 0,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--color-text-light)',
                        opacity: idx >= filtered.length - 1 ? 0.4 : 1,
                        pointerEvents: idx >= filtered.length - 1 ? 'none' : 'auto',
                      }}
                    >
                      <ChevronDown size={16} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

function formatTime(timestamp: number): string {
  if (!timestamp) return '';
  const now = Date.now() / 1000;
  const diff = now - timestamp;

  if (diff < 60) return '刚刚';
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`;
  if (diff < 604800) return `${Math.floor(diff / 86400)}天前`;

  return new Date(timestamp * 1000).toLocaleDateString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
  });
}
