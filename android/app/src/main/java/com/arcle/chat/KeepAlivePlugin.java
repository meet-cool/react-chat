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
 * JS 桥接：Web 层可调用 KeepAlive.start({token, apiBase}) 启动保活前台服务，
 * 并把登录凭据与 API 地址交给原生轮询；setNotifyEnabled 控制前台是否弹系统通知。
 */
@CapacitorPlugin(name = "KeepAlive")
public class KeepAlivePlugin extends Plugin {

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        Intent service = new Intent(ctx, KeepAliveService.class);
        String token = call.getString("token");
        String apiBase = call.getString("apiBase");
        if (token != null && !token.isEmpty()) service.putExtra("token", token);
        if (apiBase != null && !apiBase.isEmpty()) service.putExtra("apiBase", apiBase);
        try {
            ContextCompat.startForegroundService(ctx, service);
            call.resolve();
        } catch (Exception e) {
            call.reject("启动保活服务失败: " + e.getMessage());
        }
    }

    @PluginMethod
    public void setNotifyEnabled(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled");
        if (enabled != null) {
            KeepAliveService.notifyEnabled = enabled;
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(), KeepAliveService.class));
        call.resolve();
    }
}
