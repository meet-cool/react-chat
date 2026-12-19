import { conversationApi, messageApi, roomApi } from './api';
import { isNativeApp, setKeepAliveNotifyEnabled } from './native';
import type { ChatMessage, Conversation, Room } from '../types';

/**
 * 后台消息通知协调层
 *
 * - 原生 App：轮询与系统通知由原生 KeepAliveService 承担（进程级，划掉 App 也能收）。
 *   本模块只做前台/后台开关——前台不弹系统通知（应用内提示音接管），回后台恢复。
 * - 浏览器/PWA：document.hidden 时继续轮询（后台计时器约 1 次/分钟），
 *   有新消息用 Notification API 弹系统通知；标签页关闭后由 Web Push（后端推送）兜底。
 *
 * 去重策略（浏览器侧）：
 * - 私聊按 last_message_time 去重；未登记过的旧会话只提醒 5 分钟内的未读，防历史轰炸
 * - 房间按最新消息 id 基线；进入后台首轮静默建基线（回前台即重置）
 */

const SCAN_INTERVAL_MS = 20000;
/** 会话首次进入视野时只提醒最近 5 分钟内的未读，防止历史未读轰炸 */
const RECENT_WINDOW_MS = 5 * 60 * 1000;

let running = false;
let listening = false;
let scanTimer: ReturnType<typeof setTimeout> | null = null;

/** 各房间「进入后台那一刻」的最新消息 id 基线（浏览器侧） */
const roomBaseline = new Map<number, number>();
/** 已提醒过的私聊会话：convId -> 已提醒的 last_message_time（浏览器侧，整轮会话有效） */
const convSeen = new Map<number, number>();

export function startBackgroundNotifier(): void {
  if (running) return;
  running = true;
  if (!listening) {
    listening = true;
    document.addEventListener('visibilitychange', onVisibility);
  }
  // 启动时可能已在后台（如从通知点回前瞬间），直接接手
  if (document.hidden) {
    onEnterBackground();
  } else {
    onEnterForeground();
  }
}

export function stopBackgroundNotifier(): void {
  running = false;
  cancelScan();
  if (listening) {
    listening = false;
    document.removeEventListener('visibilitychange', onVisibility);
  }
  roomBaseline.clear();
  convSeen.clear();
  void setKeepAliveNotifyEnabled(false);
}

function onVisibility(): void {
  if (!running) return;
  if (document.hidden) {
    onEnterBackground();
  } else {
    onEnterForeground();
  }
}

function onEnterBackground(): void {
  if (isNativeApp()) {
    // 原生：通知交给 KeepAliveService 的轮询线程
    void setKeepAliveNotifyEnabled(true);
    return;
  }
  roomBaseline.clear();
  scheduleScan(600);
}

function onEnterForeground(): void {
  if (isNativeApp()) {
    void setKeepAliveNotifyEnabled(false);
    return;
  }
  cancelScan();
}

function scheduleScan(delayMs: number): void {
  if (!running || scanTimer) return;
  scanTimer = setTimeout(() => {
    scanTimer = null;
    void runScan();
  }, delayMs);
}

function cancelScan(): void {
  if (scanTimer) {
    clearTimeout(scanTimer);
    scanTimer = null;
  }
}

async function runScan(): Promise<void> {
  if (!running || !document.hidden || isNativeApp()) return;
  await scanConversations();
  await scanRooms();
  scheduleScan(SCAN_INTERVAL_MS);
}

async function scanConversations(): Promise<void> {
  let convs: Conversation[];
  try {
    convs = await conversationApi.list();
  } catch {
    return;
  }
  for (const c of convs) {
    try {
      if (!c || c.unread <= 0) continue;
      const seen = convSeen.get(c.id);
      if (seen !== undefined && c.last_message_time <= seen) continue;
      const age = Date.now() - c.last_message_time * 1000;
      if (seen === undefined && age > RECENT_WINDOW_MS) {
        convSeen.set(c.id, c.last_message_time); // 老未读只登记不轰炸
        continue;
      }
      convSeen.set(c.id, c.last_message_time);
      showWebNotification(c.other_username || '新消息', msgPreview(c.last_message, 'text'));
    } catch {
      // 单个会话失败不影响其余
    }
  }
}

async function scanRooms(): Promise<void> {
  let joined: Room[];
  try {
    joined = (await roomApi.list()).filter((r) => r.joined);
  } catch {
    return;
  }
  for (const r of joined) {
    try {
      const list: ChatMessage[] = await messageApi.list(r.id, { limit: 1 });
      const latest = list[list.length - 1]; // 接口统一升序返回，末尾即最新
      if (!latest) continue;
      const base = roomBaseline.get(r.id);
      roomBaseline.set(r.id, Math.max(base ?? 0, latest.id));
      if (base === undefined) continue; // 基线首建轮静默
      if (latest.id <= base) continue;
      if (latest.is_self || latest.is_recalled) continue;
      showWebNotification(r.name || '聊天室', `${latest.username || '有人'}：${msgPreview(latest.content, latest.type)}`);
    } catch {
      // 单个房间失败不影响其余
    }
  }
}

/** 浏览器系统通知（仅 document.hidden 场景调用；权限未授予时静默跳过） */
function showWebNotification(title: string, body: string): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    new Notification(title || '弧光', {
      body: body || '收到新消息',
      tag: 'arcle-message',
      icon: '/pwa-192.png',
    });
  } catch {
    // 部分 Android 浏览器要求走 SW 通知，失败静默
  }
}

/** 消息内容转通知预览文案 */
function msgPreview(content: string, type: string): string {
  if (type === 'dice') return '[骰子]';
  if (type === 'pat') return content || '[拍一拍]';
  const s = (content || '').trim();
  if (!s) return '[消息]';
  if (/\[img\]/i.test(s)) return '[图片]';
  if (/^https?:\/\//i.test(s)) return '[链接]';
  return s.length > 60 ? `${s.slice(0, 60)}…` : s;
}
