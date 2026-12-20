import {
  MessageSquare,
  Hash,
  UsersRound,
  BookUser,
  Heart,
  SendHorizonal,
  Star,
  Sparkles,
  Puzzle,
  Camera,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  User,
  Settings,
  Menu as MenuIcon,
  BookOpen,
  X,
  Megaphone,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { SidebarCategory } from './chat-types';

interface ChatSidebarNavProps {
  category: SidebarCategory;
  showLabels: boolean;
  indicatorTop: number;
  indicatorHeight: number;
  categoryBtnRefs: React.RefObject<Map<string, HTMLButtonElement>>;
  onCategoryClick: (k: SidebarCategory) => void;
  onToggleLabels: () => void;
  onNavigateToProfile: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  onOpenMbti: () => void;
}

const CATEGORIES: { k: SidebarCategory; label: string; icon: typeof MessageSquare }[] = [
  { k: 'recent', label: '最近', icon: MessageSquare },
  { k: 'rooms', label: '聊天室', icon: Hash },
  { k: 'groups', label: '群聊', icon: UsersRound },
  { k: 'contacts', label: '通讯录', icon: BookUser },
  { k: 'confession', label: '表白墙', icon: Heart },
  { k: 'bottle', label: '漂流瓶', icon: SendHorizonal },
  { k: 'moments', label: '朋友圈', icon: Camera },
  { k: 'points', label: '积分中心', icon: Star },
  { k: 'extensions', label: 'AI 广场', icon: Sparkles },
  { k: 'plugins', label: '小程序市场', icon: Puzzle },
  { k: 'news', label: '公告', icon: Megaphone },
  { k: 'english', label: '英语学习', icon: GraduationCap },
];

export function ChatSidebarNav({
  category,
  showLabels,
  indicatorTop,
  indicatorHeight,
  categoryBtnRefs,
  onCategoryClick,
  onToggleLabels,
  onNavigateToProfile,
  onOpenSettings,
  onOpenGuide,
  onOpenMbti,
}: ChatSidebarNavProps) {
  // 底部菜单栏（个人主页 / 设置 / 新手指导 + 屏幕放不下时收纳的「其他分类」）
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLDivElement>(null);

  // 按可用高度自动决定左侧直接显示几个分类（超出部分收进「菜单」下拉），
  // 屏幕太矮时不再撑出/裁切。窗口 resize / 展开收起标签时重算。
  const [visibleCount, setVisibleCount] = useState(CATEGORIES.length);
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const calc = () => {
      const host = nav.parentElement;
      const totalH = host && host.clientHeight > 0 ? host.clientHeight : window.innerHeight;
      // 采样实际尺寸（避免写死）：分类行高 / 收起行 / 菜单行
      const sample = nav.querySelector<HTMLElement>('[data-cat-btn]');
      const rowH = sample ? sample.offsetHeight : 40;
      const gap = 8; // gap-2
      const collapseH = nav.querySelector<HTMLElement>('[data-nav-collapse]')?.offsetHeight ?? 38;
      const menuH = nav.querySelector<HTMLElement>('[data-nav-menu]')?.offsetHeight ?? 44;
      const pad = 32; // py-4
      // 可用高度：总高 − 上下 padding − 收起行 − 菜单行 − 间隔
      const avail = totalH - pad - collapseH - menuH - gap * 2;
      const n = Math.max(3, Math.min(CATEGORIES.length, Math.floor((avail + gap) / (rowH + gap))));
      setVisibleCount(n);
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(nav);
    if (nav.parentElement) ro.observe(nav.parentElement);
    window.addEventListener('resize', calc);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', calc);
    };
  }, [showLabels]);

  // 屏幕放不下、收进「菜单」下拉的分类
  const overflowCats = CATEGORIES.slice(visibleCount);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const menuItems: { label: string; icon: typeof User; onClick: () => void }[] = [
    { label: '个人主页', icon: User, onClick: onNavigateToProfile },
    { label: '设置', icon: Settings, onClick: onOpenSettings },
    { label: '新手指导', icon: BookOpen, onClick: onOpenGuide },
  ];

  return (
    <div
      ref={navRef}
      className="flex flex-col items-center py-4 gap-2 border-r flex-shrink-0 relative transition-all duration-200"
      style={{
        borderColor: 'var(--color-divider)',
        background: 'var(--color-card-alt)',
        // 展开标签时加宽到 160px 显示完整中文标签，收起时 56px 仅图标
        width: showLabels ? 160 : 56,
      }}
    >
      {/* 左侧活跃指示条 */}
      <div
        className="absolute left-0 w-1 rounded-r"
        style={{
          height: indicatorHeight,
          background: 'var(--color-primary)',
          opacity: 0.8,
          boxShadow: '0 0 6px var(--color-primary)',
          top: indicatorTop,
          transition: 'top 0.2s ease-out, height 0.2s ease-out',
        }}
      />

      {/* 分类按钮（按屏幕高度自动决定直接显示几个，放不下的收进「菜单」下拉） */}
      {CATEGORIES.slice(0, visibleCount).map((c) => {
        const Icon = c.icon;
        const isActive = category === c.k;
        return (
          <button
            key={c.k}
            data-cat-btn=""
            ref={(el) => {
              if (el) {
                (categoryBtnRefs as React.RefObject<Map<string, HTMLButtonElement>>).current?.set(c.k, el);
              }
            }}
            onClick={() => onCategoryClick(c.k)}
            className={`flex items-center gap-3 px-2 py-2.5 rounded-sm transition-all duration-150 w-full ${
              showLabels ? 'justify-start' : 'justify-center'
            }`}
            style={
              isActive
                ? {
                    background: 'var(--color-primary-light)',
                    color: 'var(--color-primary)',
                    borderLeft: '3px solid var(--color-primary)',
                  }
                : {
                    color: 'var(--color-text-light)',
                    background: 'transparent',
                  }
            }
            onMouseEnter={(e) => {
              if (!isActive) e.currentTarget.style.background = 'var(--color-hover-bg)';
            }}
            onMouseLeave={(e) => {
              if (!isActive) e.currentTarget.style.background = 'transparent';
            }}
            title={c.label}
          >
            <Icon size={20} />
            {showLabels && <span className="text-sm font-medium truncate">{c.label}</span>}
          </button>
        );
      })}

      {/* 切换标签显示 */}
      <button
        data-nav-collapse=""
        onClick={onToggleLabels}
        className={`flex items-center gap-2 px-2 py-2 rounded-sm transition-all duration-150 w-full text-xs ${
          showLabels ? 'justify-start' : 'justify-center'
        }`}
        style={{ color: 'var(--color-text-muted)', background: 'transparent' }}
        onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-hover-bg)')}
        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
        title={showLabels ? '收起文字' : '显示文字'}
      >
        {showLabels ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
        {showLabels && <span>收起</span>}
      </button>

      <div className="flex-1" />

      {/* 菜单栏：个人主页 / 设置 / 新手指导 */}
      <div ref={menuRef} className="relative w-full flex justify-center">
        {menuOpen && (
          <div
            className="fixed bottom-16 left-2 w-44 shadow-[var(--shadow-lg)]"
            style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderRadius: 'var(--app-radius)', zIndex: 200, maxHeight: '60vh', overflowY: 'auto' }}
          >
            <div className="flex items-center justify-between px-3 py-2 border-b" style={{ borderColor: 'var(--color-divider)' }}>
              <span className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>菜单</span>
              <button onClick={() => setMenuOpen(false)} className="p-0.5" style={{ color: 'var(--color-text-muted)' }} aria-label="关闭菜单">
                <X size={13} />
              </button>
            </div>
            {menuItems.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  onClick={() => { setMenuOpen(false); item.onClick(); }}
                  className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-colors text-left"
                  style={{ background: 'transparent', border: 'none', color: 'var(--color-text)' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-hover-bg)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                >
                  <Icon size={16} style={{ color: 'var(--color-primary)' }} />
                  {item.label}
                </button>
              );
            })}
            {/* 屏幕高度放不下、收进菜单的其它分类（随窗口高度自动增减） */}
            {overflowCats.length > 0 && (
              <>
                <div
                  className="px-3 pt-2 pb-1 text-[11px] font-medium"
                  style={{ color: 'var(--color-text-muted)' }}
                >
                  其它分类
                </div>
                {overflowCats.map((c) => {
                  const Icon = c.icon;
                  const isActive = category === c.k;
                  return (
                    <button
                      key={c.k}
                      ref={(el) => {
                        if (el) {
                          (categoryBtnRefs as React.RefObject<Map<string, HTMLButtonElement>>).current?.set(c.k, el);
                        }
                      }}
                      onClick={() => { setMenuOpen(false); onCategoryClick(c.k); }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-colors text-left"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: isActive ? 'var(--color-primary)' : 'var(--color-text)',
                        fontWeight: isActive ? 600 : 400,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-hover-bg)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <Icon size={16} style={{ color: 'var(--color-primary)' }} />
                      {c.label}
                    </button>
                  );
                })}
              </>
            )}
          </div>
        )}
        <button
          data-nav-menu=""
          onClick={() => setMenuOpen((v) => !v)}
          className={`flex items-center gap-3 px-2 py-2.5 rounded-sm transition-all duration-150 w-full ${
            showLabels ? 'justify-start' : 'justify-center'
          }`}
          style={{ color: 'var(--color-text-light)', background: menuOpen ? 'var(--color-hover-bg)' : 'transparent' }}
          onMouseEnter={(e) => { if (!menuOpen) e.currentTarget.style.background = 'var(--color-hover-bg)'; }}
          onMouseLeave={(e) => { if (!menuOpen) e.currentTarget.style.background = 'transparent'; }}
          title="菜单"
        >
          <MenuIcon size={22} />
          {showLabels && <span className="text-sm font-medium truncate">菜单</span>}
        </button>
      </div>
    </div>
  );
}
