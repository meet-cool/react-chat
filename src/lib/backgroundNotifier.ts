import { LocalNotifications } from '@capacitor/local-notifications';
import { conversationApi, messageApi, roomApi } from './api';
import { isNativeApp } from './native';
import type { ChatMessage, Conversation, Room } from '../types';

/**
 * 后台消息通知（仅 Capacitor 原生壳内生效，Web 端为空操作）
 *
 * 背景：useLongPolling 在 document.hidden 时会停止轮询，App 进后台后收不到消息。
 * 保活前台服务维持进程存活，本模块在进入后台后接力扫描：
 * - 私聊：conversationApi.list() 的 unread > 0 时提醒（按 last_message_time 去重）
 * - 聊天室：对每个已加入房间拉最新一条消息，与进入后台时的基线比对，有新消息则提醒
 *
 * 行为约定：
 * - 仅 document.hidden 时扫描；回前台立即停止并清除已投递的系统通知
 * - 每次进入后台重建房间基线（避免把前台已读的消息再提醒一遍）
 * - 私聊按 last_message_time 去重，未提醒过的老会话只在 5 分钟窗口内提醒，避免轰炸
 * - 所有请求失败静默忽略（后台断网/休眠是常态），下一轮自动重试
 */

const SCAN_INTERVAL_MS = 20000;
/** 会话首次进入视野时只提醒最近 5 分钟内的未读，防止历史未读轰炸 */
const RECENT_WINDOW_MS = 5 * 60 * 1000;
/** 房间通知 id 偏移量，避免与私聊会话 id 撞通知 id（Android 同 id 会互相覆盖） */
const ROOM_NOTIFY_ID_BASE = 1000000;
const CHANNEL_ID = 'arcle-messages';

let running = false;
let listening = false;
let scanTimer: ReturnType<typeof setTimeout> | null = null;
let channelReady = false;

/** 各房间「进入后台那一刻」的最新消息 id 基线 */
const roomBaseline = new Map<number, number>();
/** 已提醒过的私聊会话：convId -> 已提醒的 last_message_time */
const convSeen = new Map<number, number>();

export function startBackgroundNotifier(): void {
  if (!isNativeApp() || running) return;
  running = true;
  if (!listening) {
    listening = true;
    document.addEventListener('visibilitychange', onVisibility);
  }
  // 启动时可能已在后台（如从通知栏点回前 App 仍处于 hidden 的瞬间），直接开跑
  if (document.hidden) {
    resetRoomBaseline();
    scheduleScan(600);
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
  void clearDelivered();
}

function onVisibility(): void {
  if (!running) return;
  if (document.hidden) {
    resetRoomBaseline();
    scheduleScan(600);
  } else {
    cancelScan();
    void clearDelivered();
  }
}

function resetRoomBaseline(): void {
  roomBaseline.clear();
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
  if (!running || !document.hidden) return;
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
      await notify('private', c.id, c.other_username || '新消息', msgPreview(c.last_message, 'text'));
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
      const body = `${latest.username || '有人'}：${msgPreview(latest.content, latest.type)}`;
      await notify('room', r.id, r.name || '聊天室', body);
    } catch {
      // 单个房间失败不影响其余
    }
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

async function ensureChannel(): Promise<boolean> {
  if (channelReady) return true;
  try {
    await LocalNotifications.createChannel({
      id: CHANNEL_ID,
      name: '消息通知',
      description: '收到新消息时提醒',
      // importance 4 = IMPORTANCE_HIGH：横幅 + 默认提示音
      importance: 4,
      lights: true,
      vibration: true,
    });
    channelReady = true;
  } catch {
    channelReady = false;
  }
  return channelReady;
}

async function notify(kind: 'room' | 'private', id: number, title: string, body: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const withChannel = await ensureChannel();
    await LocalNotifications.schedule({
      notifications: [
        {
          id: kind === 'room' ? ROOM_NOTIFY_ID_BASE + id : id,
          title,
          body,
          ...(withChannel ? { channelId: CHANNEL_ID } : {}),
          extra: { kind, id },
        },
      ],
    });
  } catch {
    // 通知失败不影响主流程
  }
}

async function clearDelivered(): Promise<void> {
  try {
    await LocalNotifications.removeAllDeliveredNotifications();
  } catch {
    // 静默
  }
}
