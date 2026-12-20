// AI 聊天页自有网络层（不依赖共享 api.ts 改动）：公开接口 + 诊断用
import { getApiBaseUrl, getToken } from '../../lib/api';

const base = () => getApiBaseUrl();

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const res = await fetch(`${base()}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as { code: number; data: T; msg?: string };
  if (json.code !== 200) throw new Error(json.msg || `code=${json.code}`);
  return json.data;
}

/** 站点公告（公开接口 GET /chat/notice；system_config.site_notice，未设置返回空串） */
export const fetchNotice = async (): Promise<string> => {
  const data = await http<{ notice?: string }>('/chat/notice');
  return (data.notice ?? '').trim();
};

/** 诊断：ping 后端（走公开 notice 接口，测 API 可达性 + 耗时） */
export async function pingApi(): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t0 = performance.now();
  try {
    await fetchNotice();
    return { ok: true, ms: Math.round(performance.now() - t0), detail: `reachable (${Math.round(performance.now() - t0)}ms)` };
  } catch (e) {
    return { ok: false, ms: Math.round(performance.now() - t0), detail: e instanceof Error ? e.message : 'unreachable' };
  }
}
