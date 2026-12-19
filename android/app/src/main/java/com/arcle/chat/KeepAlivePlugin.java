package com.arcle.chat;

import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * JS 桥接：Web 层可调用 KeepAlive.start() 启动保活前台服务，
 * 避免在应用首次打开后直接依赖开机广播。
 */
@CapacitorPlugin(name = "KeepAlive")
public class KeepAlivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        Intent service = new Intent(ctx, KeepAliveService.class);
        try {
            ContextCompat.startForegroundService(ctx, service);
            call.resolve();
        } catch (Exception e) {
            call.reject("启动保活服务失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        call.resolve();
    }
}
