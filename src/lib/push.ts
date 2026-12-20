import { getApiBaseUrl, getToken } from './api';
import { isNativeApp } from './native';

/**
 * Web Push 订阅（浏览器 / PWA 场景）
 *
 * 前提：/sw.js 已注册（main.tsx 生产环境注册）且实现了 push 事件处理。
 * 服务端未配置 VAPID 时 public-key 返回空串 → 跳过订阅（但通知权限已申请，
 * 供「后台标签页轮询 + Notification API」使用）。
 * Capacitor 原生壳不走这里（消息通知由原生 KeepAliveService 轮询承担）。
 */

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output.buffer as ArrayBuffer;
}

interface PushSubscriptionJSONLike {
  endpoint?: string;
  keys?: Record<string, string>;
}

/** denied 日志只记一次，不重复刷 console */
let deniedLogged = false;

/** 登录后调用：申请通知权限 + 向后端登记推送订阅。全程静默失败，不阻塞登录流程 */
export async function setupWebPush(): Promise<void> {
  if (isNativeApp()) return;
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    if (!getToken()) return; // 未登录不订阅

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      // denied 只记一次日志：权限被拒后不可恢复，全程静默不重试、不再打扰（页面内兜底通知同样不可用）
      if (permission === 'denied' && !deniedLogged) {
        deniedLogged = true;
        console.warn('[Push] Notification 权限已被拒绝：系统通知不可用，后续不再请求（需用户在浏览器设置中手动开启）');
      }
      return;
    }

    const reg = await navigator.serviceWorker.ready;
    const res = await fetch(`${getApiBaseUrl()}/chat/push/public-key`);
    if (!res.ok) return;
    const body = await res.json();
    const publicKey: string = body?.data?.public_key || '';
    if (!publicKey) return; // 服务端未启用推送

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    const raw = sub.toJSON() as PushSubscriptionJSONLike;
    if (!raw.endpoint || !raw.keys?.p256dh || !raw.keys?.auth) return;

    await fetch(`${getApiBaseUrl()}/chat/push/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ endpoint: raw.endpoint, keys: raw.keys }),
    });
  } catch {
    // 订阅失败不影响主功能（App 内与后台标签页场景另有通知路径）
  }
}
