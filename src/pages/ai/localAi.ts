// 游客轨：AI 会话/消息的 localStorage 本地存储（「TXT 本地存储」双轨之本地侧）
// 登录轨走后端 ai_chats/ai_msgs；游客无 JWT，会话仅落在本设备，注册后可手动备份为 TXT。
import type { LocalChat, LocalMsg, LocalKpi } from './types';

const CHATS = 'arcle_ai_chats';
const MSGS = 'arcle_ai_msgs';
const FIRST_USE = 'arcle_ai_first_use';
const LAST_USE = 'arcle_ai_last_use';

/** 字符数/4 粗估 token（与后端 AiService 估算口径一致，仅本地展示用） */
export const estTokens = (s: string): number => Math.ceil(s.length / 4);

const read = <T>(key: string): T | null => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};
const write = (key: string, val: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch {
    /* 配额满则静默（诊断面板会显示占用） */
  }
};

export const localChats = (): LocalChat[] => read<LocalChat[]>(CHATS) ?? [];
export const localMsgs = (): LocalMsg[] => read<LocalMsg[]>(MSGS) ?? [];

/** 新建本地会话（首条消息前即创建，自动保存文案语义） */
export function addLocalChat(mode: string, deepThinking: boolean): LocalChat {
  const now = Math.floor(Date.now() / 1000);
  const chat: LocalChat = {
    id: `l${Date.now()}`,
    title: '新对话',
    mode,
    deep_thinking: deepThinking ? 1 : 0,
    pinned: 0,
    status: 0,
    first_msg: '',
    create_time: now,
    update_time: now,
  };
  const all = localChats();
  all.unshift(chat);
  write(CHATS, all);
  if (localStorage.getItem(FIRST_USE) === null) write(FIRST_USE, String(now));
  return chat;
}

export function updateLocalChat(id: string, patch: Partial<LocalChat>): void {
  const all = localChats().map((c) => (c.id === id ? { ...c, ...patch, update_time: Math.floor(Date.now() / 1000) } : c));
  write(CHATS, all);
}

export function deleteLocalChat(id: string): void {
  write(CHATS, localChats().filter((c) => c.id !== id));
  write(MSGS, localMsgs().filter((m) => m.chat_id !== id));
}

export function appendLocalMsg(chatId: string, role: 'user' | 'assistant', content: string, promptTokens: number, completionTokens: number, feedback: 0 | 1 | 2 = 0): void {
  const all = localMsgs();
  all.push({
    chat_id: chatId,
    role,
    content,
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    create_time: Math.floor(Date.now() / 1000),
    feedback,
  });
  write(MSGS, all);
  const now = Math.floor(Date.now() / 1000);
  write(LAST_USE, String(now));
}

export function setLocalFeedback(chatId: string, index: number, value: 0 | 1 | 2): void {
  const all = localMsgs();
  const msgs = all.filter((m) => m.chat_id === chatId);
  if (msgs[index]) {
    msgs[index] = { ...msgs[index], feedback: value };
    write(MSGS, all.filter((m) => m.chat_id !== chatId).concat(msgs));
  }
}

export function localMsgsOf(chatId: string): LocalMsg[] {
  return localMsgs().filter((m) => m.chat_id === chatId);
}

export function renameLocalChat(id: string, title: string): void {
  updateLocalChat(id, { title });
}

/** 备份全部本地会话为 TXT（Blob 下载；含会话头 + 消息行） */
export function backupLocalTxt(): void {
  const chats = localChats();
  const msgs = localMsgs();
  const lines: string[] = [`# Arcle AI 会话备份（TXT 本地存储）`, `# 导出时间: ${new Date().toLocaleString('zh-CN')}`, ''];
  for (const c of chats) {
    lines.push(`== 会话 [${c.title}] ${new Date(c.create_time * 1000).toLocaleString('zh-CN')}${c.status === 1 ? '（已归档）' : ''}${c.pinned ? '（置顶）' : ''} ==`);
    for (const m of msgs.filter((x) => x.chat_id === c.id)) {
      lines.push(`${m.role === 'user' ? '我' : 'AI'}: ${m.content}`);
    }
    lines.push('');
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `arcle-ai-chats-${new Date().toISOString().slice(0, 10)}.txt`;
  a.click();
  URL.revokeObjectURL(url);
}

/** TXT 存储占用：所有 arcle_ 前缀 localStorage 键的 JSON.stringify 长度合计（字节近似=字符数） */
export function localStorageBytes(): number {
  let bytes = 0;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key && key.startsWith('arcle_')) {
      bytes += (localStorage.getItem(key) ?? '').length;
    }
  }
  return bytes;
}

/** 游客仪表盘 KPI（本地口径） */
export function localKpi(): LocalKpi {
  const chats = localChats();
  const msgs = localMsgs();
  const user = msgs.filter((m) => m.role === 'user');
  const ai = msgs.filter((m) => m.role === 'assistant' && m.content.length > 0 && !m.content.startsWith('[提示]'));
  const totalTokens = msgs.reduce((s, m) => s + m.prompt_tokens + m.completion_tokens, 0);
  const firstRaw = localStorage.getItem(FIRST_USE);
  const lastRaw = localStorage.getItem(LAST_USE);
  return {
    api_calls: 0,
    est_calls: ai.length,
    total_tokens: totalTokens,
    avg_tokens: ai.length > 0 ? Math.floor(totalTokens / ai.length) : 0,
    conv_active: chats.filter((c) => c.status === 0).length,
    conv_archived: chats.filter((c) => c.status === 1).length,
    msg_user: user.length,
    msg_ai: ai.length,
    fb_up: msgs.filter((m) => m.feedback === 1).length,
    fb_down: msgs.filter((m) => m.feedback === 2).length,
    first_use: firstRaw ? Number(firstRaw) : null,
    last_use: lastRaw ? Number(lastRaw) : null,
    storage_bytes: localStorageBytes(),
  };
}
