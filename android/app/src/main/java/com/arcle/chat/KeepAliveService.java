package com.arcle.chat;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * 保活前台服务 + 原生消息轮询。
 *
 * 为什么要轮询放这里：WebView 里的 JS 扫描在 Activity 销毁（划掉任务）后随之死亡，
 * 前台服务若只是"挂着"等于空转。把轮询放进服务层——只要进程活着（前台服务保证），
 * 即使 WebView/Activity 已销毁，用户仍能收到新消息的系统通知。
 *
 * 数据来源（复用现有 HTTP 接口，无需后端改动）：
 * - GET {apiBase}/chat/conversations        私聊：unread > 0 且 last_message_time 变化 → 通知
 * - GET {apiBase}/chat/rooms                已加入房间列表
 * - GET {apiBase}/chat/rooms/:id/messages?limit=1   房间最新一条 → 与基线比对
 *
 * 去重策略：
 * - 私聊按 last_message_time 去重；未登记过的旧会话只提醒 5 分钟内的未读，防历史轰炸
 * - 房间按最新消息 id 基线；进入服务/重启后首轮静默建基线
 * - 通知 id 按会话折叠：同一会话的新消息覆盖上一条通知
 * - 401（token 失效）自动停用通知，等 App 下次启动携带新 token 再恢复
 *
 * JS 侧通过 KeepAlive.start({token, apiBase}) 注入凭据与地址；
 * setNotifyEnabled 控制前台不弹通知（交给应用内提示音），回后台自动恢复。
 */
public class KeepAliveService extends Service {

    public static final String CHANNEL_ID = "keepalive";
    public static final String MSG_CHANNEL_ID = "arcle-messages";
    public static final int NOTIFICATION_ID = 1001;
    private static final long SCAN_INTERVAL_MS = 20000L;
    private static final int ROOM_NOTIFY_ID_BASE = 1000000;
    private static final long RECENT_WINDOW_MS = 5 * 60 * 1000L;

    /** JS 前台时置 false（应用内提示音接管），回后台置 true。volatile 供轮询线程读取 */
    public static volatile boolean notifyEnabled = true;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    /** 轮询循环令牌：startLoop 递增，旧循环自动退出（避免 token 更新后旧链路残留） */
    private long loopToken = 0;

    // 轮询凭据与状态（仅轮询线程访问）
    private String token = "";
    private String apiBase = "";
    private boolean authFailed = false;
    private boolean firstScan = true;
    private final Map<Integer, Long> convSeen = new HashMap<>();
    private final Map<Integer, Long> roomBaseline = new HashMap<>();

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        Notification notification = buildNotification();
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
        if (intent != null) {
            String newToken = intent.getStringExtra("token");
            String newBase = intent.getStringExtra("apiBase");
            if (newToken != null && !newToken.isEmpty()) {
                token = newToken;
                authFailed = false; // 新 token 到位，恢复轮询
            }
            if (newBase != null && !newBase.isEmpty()) {
                apiBase = newBase.replaceAll("/+$", "");
            }
        }
        startLoop();
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        loopToken++; // 终止轮询链
        super.onDestroy();
    }

    /** 启动（或随新凭据重启）20s 周期轮询链 */
    private void startLoop() {
        if (apiBase.isEmpty()) return;
        final long myToken = ++loopToken;
        handler.postDelayed(new Runnable() {
            @Override
            public void run() {
                final long self = loopToken;
                executor.execute(new Runnable() {
                    @Override
                    public void run() {
                        if (self != loopToken || myToken != loopToken) return;
                        try {
                            scan();
                        } catch (Exception e) {
                            // 网络失败/解析失败静默，下一轮重试
                        }
                        if (self != loopToken || myToken != loopToken) return;
                        handler.postDelayed(this, SCAN_INTERVAL_MS);
                    }
                });
            }
        }, 600L);
    }

    // ────────────────────────── 轮询实现 ──────────────────────────

    private void scan() {
        if (token.isEmpty() || apiBase.isEmpty() || authFailed) return;
        scanConversations();
        scanRooms();
        firstScan = false;
    }

    private void scanConversations() {
        JSONObject resp = httpGet(apiBase + "/chat/conversations");
        if (resp == null) return;
        JSONArray list = resp.optJSONArray("data");
        if (list == null) return;
        for (int i = 0; i < list.length(); i++) {
            JSONObject c = list.optJSONObject(i);
            if (c == null) continue;
            int convId = c.optInt("id", 0);
            int unread = c.optInt("unread", 0);
            long lastTime = c.optLong("last_message_time", 0L);
            if (convId <= 0 || unread <= 0) continue;
            Long seen = convSeen.get(convId);
            if (seen != null && lastTime <= seen) continue;
            if (seen == null && (System.currentTimeMillis() - lastTime * 1000L) > RECENT_WINDOW_MS) {
                convSeen.put(convId, lastTime); // 老未读只登记不轰炸
                continue;
            }
            convSeen.put(convId, lastTime);
            notifyMessage(convId, c.optString("other_username", ""), c.optString("last_message", ""));
        }
    }

    private void scanRooms() {
        JSONObject resp = httpGet(apiBase + "/chat/rooms");
        if (resp == null) return;
        JSONArray list = resp.optJSONArray("data");
        if (list == null) return;
        for (int i = 0; i < list.length(); i++) {
            JSONObject r = list.optJSONObject(i);
            if (r == null || !r.optBoolean("joined", false)) continue;
            int roomId = r.optInt("id", 0);
            if (roomId <= 0) continue;
            JSONObject msgResp = httpGet(apiBase + "/chat/rooms/" + roomId + "/messages?limit=1");
            if (msgResp == null) continue;
            JSONArray msgs = msgResp.optJSONArray("data");
            if (msgs == null || msgs.length() == 0) continue;
            // 接口统一按 id 升序返回，末尾即最新
            JSONObject m = msgs.optJSONObject(msgs.length() - 1);
            if (m == null) continue;
            long latestId = m.optLong("id", 0);
            Long base = roomBaseline.get(roomId);
            roomBaseline.put(roomId, Math.max(base == null ? 0L : base, latestId));
            if (base == null) continue;            // 基线首建轮静默
            if (latestId <= base) continue;
            if (m.optBoolean("is_self", false) || m.optBoolean("is_recalled", false)) continue;
            String username = m.optString("username", "");
            notifyMessage(roomId + ROOM_NOTIFY_ID_BASE, r.optString("name", "聊天室"),
                    (username.isEmpty() ? "有人" : username) + "：" + preview(m.optString("type", "text"), m.optString("content", "")));
        }
    }

    // ────────────────────────── HTTP ──────────────────────────

    /** GET JSON；返回解析后的根对象；401 视为 token 失效（置位并停止通知） */
    private JSONObject httpGet(String urlStr) {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(urlStr);
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(15000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Authorization", "Bearer " + token);
            int code = conn.getResponseCode();
            if (code == 401) {
                authFailed = true;
                return null;
            }
            if (code != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(code >= 400 ? conn.getErrorStream() : conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }
            return new JSONObject(sb.toString());
        } catch (Exception e) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    // ────────────────────────── 通知 ──────────────────────────

    private void notifyMessage(int notifyId, String title, String body) {
        if (!notifyEnabled || authFailed) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        if (Build.VERSION.SDK_INT >= 33 && !nm.areNotificationsEnabled()) return;

        // 点击通知回到应用（singleTask，恢复至上次浏览位置）
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        PendingIntent pi = null;
        if (launch != null) {
            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            pi = PendingIntent.getActivity(this, notifyId, launch,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        }

        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                ? new Notification.Builder(this, MSG_CHANNEL_ID)
                : new Notification.Builder(this);
        Notification notification = builder
                .setContentTitle(title.isEmpty() ? "弧光" : title)
                .setStyle(new Notification.BigTextStyle().bigText(body.isEmpty() ? "收到新消息" : body))
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build();
        try {
            nm.notify(notifyId, notification);
        } catch (SecurityException e) {
            // 无通知权限，静默
        }
    }

    private void createChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel keep = new NotificationChannel(
                CHANNEL_ID, "消息保活", NotificationManager.IMPORTANCE_LOW);
        keep.setDescription("保持弧光在后台接收新消息");
        keep.setShowBadge(false);
        nm.createNotificationChannel(keep);

        NotificationChannel msg = new NotificationChannel(
                MSG_CHANNEL_ID, "消息通知", NotificationManager.IMPORTANCE_HIGH);
        msg.setDescription("收到新消息时提醒");
        msg.enableVibration(true);
        msg.enableLights(true);
        nm.createNotificationChannel(msg);
    }

    private Notification buildNotification() {
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= 26) {
            builder = new Notification.Builder(this, CHANNEL_ID);
        } else {
            builder = new Notification.Builder(this);
        }
        return builder
                .setContentTitle("弧光")
                .setContentText("正在后台接收新消息")
                .setSmallIcon(android.R.drawable.stat_notify_chat)
                .setOngoing(true)
                .build();
    }

    /** 消息内容转通知预览（与前端展示口径一致） */
    private static String preview(String type, String content) {
        if ("dice".equals(type)) return "[骰子]";
        if ("pat".equals(type)) return content.isEmpty() ? "[拍一拍]" : content;
        String s = content.trim();
        if (s.isEmpty()) return "[消息]";
        if (s.toLowerCase().contains("[img]")) return "[图片]";
        if (s.matches("(?i)^https?://.*")) return "[链接]";
        return s.length() > 60 ? s.substring(0, 60) + "…" : s;
    }
}
