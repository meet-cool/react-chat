package com.arcle.chat;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * 开机自启：系统 BOOT_COMPLETED 广播后拉起保活前台服务。
 * 前提：用户已在系统设置中允许本应用"自启动"（国产 ROM 默认禁止）。
 */
public class BootReceiver extends BroadcastReceiver {

    private static final String BOOT_COMPLETED = "android.intent.action.BOOT_COMPLETED";
    private static final String QUICKBOOT_POWERON = "android.intent.action.QUICKBOOT_POWERON";

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent == null ? null : intent.getAction();
        if (BOOT_COMPLETED.equals(action) || QUICKBOOT_POWERON.equals(action)) {
            Intent service = new Intent(context, KeepAliveService.class);
            context.startForegroundService(service);
        }
    }
}
