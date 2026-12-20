import { conversationApi, messageApi, roomApi } from './api';
import { isNativeApp, setKeepAliveNotifyEnabled } from './native';
import { hasNotified, notifyInApp, previewOf } from './notify';
import type { ChatMessage, Conversation, Room } from '../types';

/**
 * 后台消息通知协调层
 *
 * - 原生 App：轮询与系统通知由原生 KeepAliveService 承担（进程级，划掉 App 也能收）。
 *   本模块只做前台/后台开关——前台不弹系统通知（应用内提示音接管），回后台恢复。
 * - 浏览器/PWA：document.hidden 时继续轮询（后台计时器约 1 次/分钟），
 *   有新消息用 Notification API 弹系统通知；标签页关闭后由 Web Push（后端推送）兜底。
 *
 * 去重策略（浏览器侧，三方共享 notify.ts 的 tag + 注册表，同一条消息只弹一次）：
 * - 响铃位兜底（长轮询到消息处）立即弹，扫描层通过 hasNotified 跳过已弹过的消息
 * - 页面被 SW 控制时（生产 PWA）OS 通知归 SW push 路径，扫描层与响铃位全部让位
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
      // 响铃位兜底已弹过这条（同会话同消息）则跳过，只推进基线
      if (hasNotified('private', c.other_id, c.last_message_id ?? 0)) continue;
      notifyInApp(
        'private',
        c.other_id,
        c.last_message_id ?? 0,
        c.other_username || '新消息',
        previewOf('text', c.last_message)
      );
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
      // 响铃位兜底已弹过这条消息则跳过，只推进基线
      if (hasNotified('room', r.id, latest.id)) continue;
      notifyInApp(
        'room',
        r.id,
        latest.id,
        `${r.name ? `${r.name} · ` : ''}${latest.username || '有人'}`,
        previewOf(latest.type, latest.content)
      );
    } catch {
      // 单个房间失败不影响其余
    }
  }
}


