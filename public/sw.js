/**
 * Arcle (Arc Light) PWA Service Worker
 * 1. 离线兜底（缓存页面）
 * 2. Web Push 事件处理：弹 OS 级系统通知 + 点击深链回对应会话
 */

const CACHE_NAME = 'arcle-shell-v2';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa-192.png',
  '/pwa-512.png',
];

// 安装：缓存页面壳（PWA 安装前提）
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

// 激活：清理旧缓存
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// 兜底：shell 资源失败时返回缓存（PWA 已启动后断网仍可打开）
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        const clone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        return res;
      })
      .catch(() => caches.match(req).then((cached) => cached || Response.error()))
  );
});

// ===== Web Push：应用不在前台（PWA 已安装 / SW 在跑 / 标签页后台）也弹 OS 级通知 =====
// 后端 payload（PushService 下发 JSON）字段：
//   title   标题（私聊=发送者昵称；房间/群=「房间名 · 昵称」）
//   body    消息预览（后端 PushService::previewOf 已截断/归一）
//   url     深链路径（缺省 /chat）
//   conv_type 'private' | 'room' | 'group'（可缺省 → 走 url 兜底，向后兼容旧 payload）
//   conv_id   会话标识（private=发送者用户id；room/group=对应 id）
//   sender    发送者昵称（展示兜底用）
function deepUrlFromPayload(data) {
  // 优先按 conv_type/conv_id 拼深链；缺字段时退回 url 字段（旧 payload 兼容）
  if (data.conv_type === 'private' && data.conv_id) return '/chat?user=' + data.conv_id;
  if (data.conv_type === 'room' && data.conv_id) return '/chat?room=' + data.conv_id;
  if (data.conv_type === 'group' && data.conv_id) return '/chat?group=' + data.conv_id;
  return data.url || '/chat';
}

function tagFromPayload(data) {
  // tag 与页面内兜底通知（src/lib/notify.ts）保持同一口径：同一条消息不双重弹
  return 'arcle-' + (data.conv_type || 'msg') + '-' + (data.conv_id != null ? data.conv_id : 'chat');
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    if (event.data) data = event.data.json() || {};
  } catch {
    try { if (event.data) data = { body: event.data.text() }; } catch { /* 保持空载荷 */ }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || '弧光', {
      body: data.body || '收到新消息',
      tag: tagFromPayload(data),
      renotify: true,
      icon: '/pwa-192.png',
      badge: '/pwa-192.png',
      data: {
        url: deepUrlFromPayload(data),
        convType: data.conv_type || '',
        convId: data.conv_id != null ? data.conv_id : null,
      },
    })
  );
});

// 点击通知：关通知 → 找已开的 app → 深链进对应会话；没有开过的 → 新开窗
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/chat';
  event.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of list) {
        let sameOrigin = false;
        try {
          sameOrigin = new URL(client.url).origin === self.location.origin;
        } catch {
          continue; // 非 URL client（如旧 SW client）跳过
        }
        if (!sameOrigin) continue;
        await client.focus();
        // 深链与当前页面不一致才导航（已停在该会话则纯 focus，避免整页刷新打断状态）
        let differs = true;
        try {
          const u = new URL(client.url);
          differs = u.pathname + u.search !== target;
        } catch {
          differs = true;
        }
        if (differs && client.navigate) {
          await client.navigate(target).catch(() => {});
        }
        return;
      }
      // 没有已开的同源页面 → 新开一个窗口直达会话
      await self.clients.openWindow(target);
    })()
  );
});
