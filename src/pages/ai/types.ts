// AI 聊天页扩展类型（031：Token 记录 / 回答反馈 / 会话置顶归档 / 仪表盘聚合）
// 与后端 AiService::getUserDashboard 031 扩展字段一一对应。

/** 仪表盘 KPI 聚合（ai_msgs 单条 SQL 汇总口径） */
export interface AiKpi {
  api_calls: number;      // 上游 usage 实值行（failed=0 且 prompt_tokens>0）
  est_calls: number;      // 估算行（failed=0 且 prompt_tokens=0，按字符/4）
  total_tokens: number;   // prompt+completion 合计
  avg_tokens: number;     // total_tokens / 有效 AI 消息数
  conv_active: number;    // status=0
  conv_archived: number;  // status=1
  msg_user: number;
  msg_ai: number;         // assistant 行数（含失败留痕）
  fb_up: number;          // feedback=1
  fb_down: number;        // feedback=2（仅统计已评价）
}

export interface AiDashboard {
  // 旧字段（保留兼容）
  chat_count: number;
  msg_count: number;
  total_calls: number;
  today_calls: number;
  daily_limit: number;
  remaining: number | null;
  tokens_est: number;     // 031 起=Token 合计（实值/估算口径）
  // 031 新增
  month_calls?: number;
  last7d_calls?: number;
  kpi?: AiKpi;
  quota?: { limit: number; remaining: number | null };
  last7d?: { date: string; total: number }[];
  token_mix?: { input: number; output: number; avg_msg: number; avg_conv: number };
  recent?: { id: number; title: string; updated_at: number; status: number; pinned: number }[];
  account?: {
    identity: string;
    uid: number;
    ip: string;
    model: string;
    sys_prompt_kb: number;
    memory: string | number | null;
    version: string;
  };
}

/** 游客本地统计（与 AiKpi 同形，全部来自 localStorage） */
export interface LocalKpi {
  api_calls: number;
  est_calls: number;
  total_tokens: number;
  avg_tokens: number;
  conv_active: number;
  conv_archived: number;
  msg_user: number;
  msg_ai: number;
  fb_up: number;
  fb_down: number;
  first_use: number | null;   // unix 秒；null=未使用
  last_use: number | null;
  storage_bytes: number;     // localStorage arcle_ 前缀键 JSON.stringify 合计
}

/** 本地会话（游客轨） */
export interface LocalChat {
  id: string;               // 'l' + 毫秒时间戳
  title: string;
  mode: string;             // fast | professional | optimize | deep(深度思考=fast+深度思考标记)
  deep_thinking: number;
  pinned: number;
  status: number;           // 0 active 1 archived
  first_msg: string;        // 首条 user 消息（搜索用）
  create_time: number;
  update_time: number;
}

/** 本地消息（游客轨） */
export interface LocalMsg {
  chat_id: string;
  role: 'user' | 'assistant';
  content: string;
  prompt_tokens: number;    // 估算：字符/4
  completion_tokens: number; // 估算：字符/4
  create_time: number;
  feedback: 0 | 1 | 2;
}

/** 界面运行诊断结果 */
export interface DiagRow {
  key: string;
  label: string;
  value: string;
  ok?: boolean | null;
}
