import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * Capacitor 原生桥接
 * - KeepAlive 由 android/.../KeepAlivePlugin.java 提供，仅在原生壳内可用
 * - Web 端（CF Pages 网页版）所有函数为安全空操作，不影响现有部署
 */

interface KeepAlivePlugin {
  start(options?: { token?: string; apiBase?: string }): Promise<void>;
  stop(): Promise<void>;
  setNotifyEnabled(options: { enabled: boolean }): Promise<void>;
}

const KeepAlive = registerPlugin<KeepAlivePlugin>('KeepAlive');

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

/** 启动保活前台服务（仅原生 App 内生效）。携带 token/apiBase 供原生层轮询使用 */
export async function startKeepAlive(token?: string, apiBase?: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await KeepAlive.start({ token, apiBase });
  } catch {
    // 保活失败不影响主功能
  }
}

/** 原生通知开关：App 前台关（应用内提示音接管），回后台开 */
export async function setKeepAliveNotifyEnabled(enabled: boolean): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await KeepAlive.setNotifyEnabled({ enabled });
  } catch {
    // 静默
  }
}

/** 申请 Android 13+ 通知权限（前台服务的常驻通知需要） */
export async function ensureNotificationPermission(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const status = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') {
      await LocalNotifications.requestPermissions();
    }
  } catch {
    // 权限申请失败不阻塞
  }
}

export interface VendorGuide {
  vendor: string;
  steps: string[];
}

/** 按 UA 识别厂商，返回对应的自启动/后台设置路径 */
export function detectVendorGuide(): VendorGuide {
  const ua = navigator.userAgent;
  if (/MIUI|Redmi|Xiaomi|MIX/i.test(ua)) {
    return {
      vendor: '小米 / 红米（MIUI）',
      steps: [
        '设置 → 应用设置 → 应用管理 → 弧光',
        '打开「自启动」开关',
        '省电策略 → 选择「无限制」',
      ],
    };
  }
  if (/HUAWEI|HONOR|HarmonyOS/i.test(ua)) {
    return {
      vendor: '华为 / 荣耀（HarmonyOS）',
      steps: [
        '设置 → 应用和服务 → 应用启动管理 → 弧光',
        '关闭「自动管理」',
        '手动管理中开启全部三项：自启动 / 关联启动 / 后台活动',
      ],
    };
  }
  if (/OPPO|ColorOS|OnePlus/i.test(ua)) {
    return {
      vendor: 'OPPO / 一加（ColorOS）',
      steps: [
        '设置 → 应用 → 应用管理 → 弧光',
        '允许「自启动」「关联启动」「后台运行」',
        '电池 → 关闭「智能功耗管控」',
      ],
    };
  }
  if (/vivo|OriginOS|IQOO|Funtouch/i.test(ua)) {
    return {
      vendor: 'vivo / iQOO（OriginOS）',
      steps: [
        '设置 → 应用与权限 → 应用管理 → 弧光',
        '打开「自启动」和「关联启动」',
        '后台功耗 → 选择「允许后台高耗电」',
      ],
    };
  }
  if (/Samsung|SM-/i.test(ua)) {
    return {
      vendor: '三星（One UI）',
      steps: [
        '设置 → 电池 → 后台使用限制',
        '从「深度睡眠」列表中移除弧光',
        '设置 → 应用 → 弧光 → 电池 → 选择「无限制」',
      ],
    };
  }
  return {
    vendor: '其他设备',
    steps: [
      '设置 → 应用 → 弧光 → 电池 → 选择「不受限制」',
      '在应用详情中找到「自启动」并打开（若有）',
      '最近任务界面下拉弧光卡片，加锁防止清理',
    ],
  };
}
