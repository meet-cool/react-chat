/**
 * Arcle 页面内兜底系统通知（Notification API）
 *
 * 三条浏览器侧通知路径共用本模块的 tag 口径与去重注册表，保证同一条消息只弹一次：
 * 1. SW push（public/sw.js）：SW 控制页面时的 OS 级通知（主路径）；
 * 2. 响铃位兜底（私聊/房间/群长轮询到消息处）：页面在后台且 SW 未控制时立即弹；
 * 3. 后台扫描层（backgroundNotifier.ts）：20s 周期扫描未读，作为长轮询停摆时的兜底。
 *
 * tag 约定：arcle-<kind>-<convId>（与 sw.js tagFromPayload 完全一致）：
 *   private → arcle-private-<对方用户id>   room → arcle-room-<房间id>   group → arcle-group-<群id>
 *
 * 权限 denied 全程静默：不重试、不重新申请、不再打扰用户（需用户自行在浏览器设置中开启）。
 */

export type NotifyKind = 'private' | 'room' | 'group' | 'msg';

/** 统一 tag（与 public/sw.js 的 tagFromPayload 同口径，同 tag 的浏览器通知会互相替换而非叠加） */
export function notifyTag(kind: NotifyKind, convId: number | string): string {
  return 'arcle-' + kind + '-' + convId;
}

/** 消息内容转通知预览（与后端 PushService::previewOf 口径一致，截断 50 字） */
export function previewOf(type: string, content: string): string {
  if (type === 'dice') return '[骰子]';
  if (type === 'pat') return content !== '' ? content : '[拍一拍]';
  const s = (content || '').trim();
  if (s === '') return '[消息]';
  if (s.includes('[img]')) return '[图片]';
  if (/^https?:\/\//i.test(s)) return '[链接]';
  return s.length > 50 ? s.slice(0, 50) + '…' : s;
}

// 跨模块去重注册表：tag → 已弹过的最大消息 id（页面会话内有效，无需持久化）
const shownMsgIds = new Map<string, number>();

function swControlling(): boolean {
  return typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && !!navigator.serviceWorker.controller;
}

/**
 * 页面内兜底系统通知（统一入口）。
 * 弹出条件（缺一不可）：
 * - document.hidden（后台标签页；前台由应用内响铃/未读角标接管，不弹 OS 通知）
 * - Notification.permission === 'granted'（denied/prompt 静默跳过，不重试）
 * - 未被 SW 控制（SW 控制时 OS 通知归 SW push 路径，避免双弹）
 * 去重：同一 (kind, convId) 下 id 不大于已弹过的消息直接跳过（响铃位 / 扫描层 / SW 三方互斥）。
 */
export function notifyInApp(
  kind: NotifyKind,
  convId: number | string,
  msgId: number,
  title: string,
  body: string
): void {
  if (typeof document === 'undefined' || !document.hidden) return;
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  if (swControlling()) return;
  const tag = notifyTag(kind, convId);
  const shown = shownMsgIds.get(tag) ?? 0;
  if (msgId <= shown) return;
  shownMsgIds.set(tag, msgId);
  try {
    new Notification(title, { body, tag, icon: '/pwa-192.png' });
  } catch {
    // 静默
  }
}

/** 该 (kind, convId) 下指定消息是否已被任一页面内路径弹过（扫描层防双弹用） */
export function hasNotified(kind: NotifyKind, convId: number | string, msgId: number): boolean {
  if (msgId <= 0) return false;
  const shown = shownMsgIds.get(notifyTag(kind, convId)) ?? 0;
  return msgId <= shown;
}
