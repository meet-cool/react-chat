import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Capacitor 配置
 * - appId 一经上架不可更改，定为 com.arcle.chat
 * - webDir 指向 vite 构建产物，CF Pages 用的 npm run build 与此共用，互不影响
 */
const config: CapacitorConfig = {
  appId: 'com.arcle.chat',
  appName: '弧光',
  webDir: 'dist',
};

export default config;
