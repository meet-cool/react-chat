import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import {
  detectVendorGuide,
  ensureNotificationPermission,
  isNativeApp,
  startKeepAlive,
} from '../lib/native';
import { getApiBaseUrl, getToken } from '../lib/api';
import { setupWebPush } from '../lib/push';
import { startBackgroundNotifier, stopBackgroundNotifier } from '../lib/backgroundNotifier';

const GUIDE_FLAG = 'arcle_native_guide_v1';

/**
 * 原生 App 守门组件（仅 Capacitor 壳内生效，Web 端渲染 null）：
 * 1. 用户登录后启动保活前台服务 + 申请通知权限 + 启动后台消息通知扫描
 * 2. 首次使用弹出「授权引导」覆盖层，带用户完成 自启动/电池白名单 设置
 */
export function KeepaliveGate({ user }: { user: { id: number } | null }): ReactElement | null {
  const native = isNativeApp();
  const [showGuide, setShowGuide] = useState(false);
  const [notified, setNotified] = useState(false);

  useEffect(() => {
    if (!user) {
      stopBackgroundNotifier();
      return;
    }
    if (native) {
      ensureNotificationPermission().then(() => setNotified(true));
      // 携带 token/apiBase 供原生服务轮询（每次登录/App 启动刷新凭据）
      startKeepAlive(getToken(), getApiBaseUrl());
    } else {
      // 浏览器/PWA：申请通知权限并登记 Web Push 订阅
      void setupWebPush();
    }
    startBackgroundNotifier();
    if (!localStorage.getItem(GUIDE_FLAG)) setShowGuide(true);
    return () => stopBackgroundNotifier();
  }, [native, user]);

  if (!native || !user || !showGuide) return null;

  const guide = detectVendorGuide();

  const finish = () => {
    localStorage.setItem(GUIDE_FLAG, '1');
    setShowGuide(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(0,0,0,0.72)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          maxWidth: 420,
          width: '100%',
          maxHeight: '85vh',
          overflowY: 'auto',
          background: 'var(--color-bg-elevated, var(--color-bg, #1b2430))',
          border: '1px solid var(--color-border, rgba(255,255,255,0.12))',
          borderRadius: 14,
          padding: '20px 18px',
        }}
      >
        <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>让弧光在后台保持消息接收</h2>
        <p style={{ margin: '0 0 16px', color: 'var(--color-text-muted, #8b98a5)', fontSize: 13, lineHeight: 1.6 }}>
          按以下三步完成授权，消息就能及时送达。不同手机路径略有差异，已为你匹配当前设备。
        </p>

        <GuideStep
          index="1"
          title="通知权限"
          desc={notified ? '已弹出授权申请，请允许通知' : '点击下方按钮授权通知'}
        />

        <GuideStep
          index="2"
          title="电池优化白名单"
          desc={`${guide.vendor}：设置 → 应用 → 弧光 → 电池 → 选择「不受限制 / 无限制」`}
        />

        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
            <StepDot index="3" /> 自启动（{guide.vendor}）
          </div>
          <ol style={{ margin: 0, paddingLeft: 30, fontSize: 13, lineHeight: 1.9, color: 'var(--color-text-muted, #8b98a5)' }}>
            {guide.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>

        <button
          onClick={finish}
          style={{
            width: '100%',
            padding: '12px 0',
            borderRadius: 10,
            border: 'none',
            background: 'var(--color-primary, #2f80ed)',
            color: '#fff',
            fontSize: 15,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          完成，开始使用
        </button>
        <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--color-text-muted, #8b98a5)', textAlign: 'center' }}>
          后续可在「更多」页重新查看本引导
        </p>
      </div>
    </div>
  );
}

function StepDot({ index }: { index: string }): ReactElement {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 20,
        height: 20,
        marginRight: 8,
        borderRadius: '50%',
        background: 'var(--color-primary, #2f80ed)',
        color: '#fff',
        fontSize: 12,
      }}
    >
      {index}
    </span>
  );
}

function GuideStep({ index, title, desc }: { index: string; title: string; desc: string }): ReactElement {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6 }}>
        <StepDot index={index} /> {title}
      </div>
      <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted, #8b98a5)', paddingLeft: 28 }}>
        {desc}
      </div>
    </div>
  );
}
