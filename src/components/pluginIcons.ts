// 插件图标映射表：plugins.icon 字段值（lucide 组件名字符串）→ lucide 组件
// 覆盖 007_plugins.sql:45-49 中 4 个内置插件的 icon 字段：
//   game_center    → Gamepad2
//   gift_system    → Gift
//   sign_in_bonus  → CalendarCheck
//   wall_poster    → Image
// 未知 icon 字符串 → 兜底 Plug
import {
  Gamepad2,
  Gift,
  CalendarCheck,
  Image as ImageIcon,
  Plug,
  type LucideIcon,
} from 'lucide-react';

export const lucideIconMap: Record<string, LucideIcon> = {
  Gamepad2,
  Gift,
  CalendarCheck,
  Image: ImageIcon,
};

/** 插件 icon 字段（字符串）→ 兜底图标：映射表取不到时返回 Plug */
export const PluginFallbackIcon: LucideIcon = Plug;
