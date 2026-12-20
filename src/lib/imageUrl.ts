/*
 * 图片/头像 URL 归一化：兼容 Pan 外链（新数据）与本地相对路径（旧数据）两种来源。
 * - Pan 外链（新数据）：https://pan.met.cc.cd/down.php/{hash}.{ext}，可能携带 ?pwd=xxx 查询参数 → 原样保留；
 * - 本地相对路径（旧数据）：/uploads/xxx.png 等 → 拼 API 基址（后端 origin）。
 * 开发环境 VITE_API_BASE_URL 显式置空（走 Vite 同源代理）时 getApiBaseUrl() 返回空串，
 * 此时相对路径原样保留，由浏览器按当前页面 origin 解析，与改动前行为一致。
 */
import { getApiBaseUrl } from './api';

/**
 * 将图片/头像字段规范化为浏览器可直接加载的地址。
 * - http(s):// 绝对链接、// 协议相对链接、data:、blob: → 原样返回；
 * - 相对路径（/uploads/... 或 uploads/...）→ 拼 getApiBaseUrl()（基址为空则保留相对路径）；
 * - 空值/纯空白 → 返回 ''，由调用方决定兜底（默认头像/占位图）。
 */
export function normalizeImageUrl(url?: string | null): string {
  if (typeof url !== 'string') return '';
  const t = url.trim();
  if (!t) return '';
  if (/^(?:https?:)?\/\//i.test(t)) return t;
  if (/^(?:data|blob):/i.test(t)) return t;
  const base = getApiBaseUrl().replace(/\/+$/, '');
  const p = t.startsWith('/') ? t : `/${t}`;
  return base ? `${base}${p}` : p;
}
