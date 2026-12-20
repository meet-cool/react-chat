import type {
  ApiResponse,
  AuthResult,
  ChatMessage,
  ContactUser,
  Conversation,
  ConversationCreateResult,
  FollowResult,
  FollowStatus,
  PrivateMessage,
  Room,
  RoomMember,
  UserInfo,
  AdminStats,
  TrendPoint,
  AdminUser,
  AdminRoom,
  AdminMessage,
  AdminPaginated,
  MessageReaction,
  ReportResult,
  Confession,
  ConfessionComment,
  PaginatedData,
  Bottle,
  BottleReply,
  SystemInfo,
  AiChat,
  AiMsg,
  AiConfig,
  AiDashboard,
  AdminNotice,
  AdminAiStats,
  AdminAiChat,
  AdminAiConfig,
  AdminAiConfigSave,
  AdminAiConfigTest,
  Moment,
  MomentComment,
  MomentSaveResult,
  DashboardData,
} from '../types';

// 默认 API 基址：
// - 开发环境（.env 中 VITE_API_BASE_URL 显式置空）→ 保留空串，请求走"同源相对路径"，
//   由 Vite 代理转发到本地后端（任意 origin：localhost / 127.0.0.1 / 局域网 IP 均可用）；
// - 生产构建（.env.production 提供 https://hug.met.cc.cd）→ 使用构建期注入值；
// - 仅当变量完全未定义时回退线上默认值。
// 注意：必须用 ?? 而非 ||——空字符串是合法的"走同源代理"语义，
// 用 || 会把空串吞掉回退到生产地址，导致局域网 IP 打开的页面请求打向线上而 Failed to fetch。
const DEFAULT_API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'https://hug.met.cc.cd';
const API_STORAGE_KEY = 'arcle_api_base';

export function getApiBaseUrl(): string {
  return localStorage.getItem(API_STORAGE_KEY) || DEFAULT_API_BASE;
}

export function setApiBaseUrl(url: string): void {
  localStorage.setItem(API_STORAGE_KEY, url.trim());
}

/** 获取本地存储的 token */
export function getToken(): string {
  return localStorage.getItem('arcle_token') || '';
}

/** 设置 token */
export function setToken(token: string): void {
  localStorage.setItem('arcle_token', token);
}

/** 清除 token */
export function clearToken(): void {
  localStorage.removeItem('arcle_token');
}

/** 管理员 token 独立存储键（与用户 token 彻底隔离） */
export const ADMIN_STORAGE_KEY = 'arcle_admin_token';

/** 获取本地存储的管理员 token */
export function getAdminToken(): string {
  return localStorage.getItem(ADMIN_STORAGE_KEY) || '';
}

/** 统一请求封装 */
interface RequestOptions extends RequestInit {
  /** 超时毫秒数，默认 15000；长轮询类请求应传更大值 */
  timeoutMs?: number;
}

/**
 * 把 fetch 网络层异常（TypeError: Failed to fetch / TimeoutError 等）翻译成带上下文的具体错误：
 * 报出「哪个请求、打到哪个域、可能是哪类网络问题」，toast/面板直接可读，便于定位。
 * 仅处理网络层异常；HTTP 状态码类业务错误不经过这里。
 */
function describeNetworkError(e: unknown, method: string, fullUrl: string): Error {
  const raw = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  let origin = fullUrl;
  let pathname = fullUrl;
  try {
    const u = new URL(fullUrl);
    origin = u.origin;
    pathname = u.pathname;
  } catch {
    /* 解析失败（相对路径等）时原样展示 */
  }
  const hints: string[] = [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    hints.push('设备当前无网络');
  }
  if (typeof location !== 'undefined' && location.protocol === 'https:' && origin.startsWith('http://')) {
    hints.push('HTTPS 页面被禁止请求 HTTP 接口（混合内容）');
  }
  if (typeof location !== 'undefined' && origin && location.origin !== origin) {
    hints.push('跨域请求可能被 CORS 拦截');
  }
  hints.push('DNS 解析失败 / 连接被重置 / 服务器不可达');
  return new Error(`${method} ${pathname} 网络请求失败：${raw}（可能原因：${hints.join('；')}）`);
}

async function request<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { timeoutMs = 15000, ...init } = options;
  const method = (init.method || 'GET').toUpperCase();
  const fullUrl = `${getApiBaseUrl()}${path}`;
  const headers: Record<string, string> = {
    // FormData 走 multipart：Content-Type 不能手写（浏览器需生成 multipart boundary），
    // 否则 PHP 收到 application/json 解析不了 file 字段；JSON body 保持默认 application/json
    ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(init.headers as Record<string, string>),
  };
  // 尊重调用方显式传入的 Authorization（如管理员 token）：仅当未提供时才附加用户 token
  const token = getToken();
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // 超时控制
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // 外部中止信号透传：长轮询调用方（会话切换/卸载）经 ctx.signal 取消在途请求；
  // 外部 abort 后 fetch 以 DOMException(AbortError) 拒绝，useLongPolling 视为「取消」不退避
  const externalSignal: AbortSignal | undefined = init.signal ?? undefined;
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', () => controller.abort(), { once: true });
    }
  }

  let res: Response;
  try {
    res = await fetch(fullUrl, { ...init, headers, signal: controller.signal });
  } catch (e) {
    clearTimeout(timer);
    if (controller.signal.aborted) {
      if (externalSignal?.aborted) {
        throw new DOMException('The user aborted a request.', 'AbortError');
      }
      throw new Error(`请求超时（${method} ${path}，${Math.round(timeoutMs / 1000)}s 无响应）`);
    }
    throw describeNetworkError(e, method, fullUrl);
  }
  clearTimeout(timer);

  // 401 未认证：清除用户 token 并广播事件（App 层监听 'arcle:unauthorized'）
  if (res.status === 401) {
    clearToken();
    window.dispatchEvent(new CustomEvent('arcle:unauthorized'));
    throw new Error('未登录或登录已过期');
  }

  if (!res.ok) {
    let json: ApiResponse<T> | undefined;
    try {
      json = await res.json();
    } catch {
      json = undefined; // 非 JSON 响应
    }
    throw new Error(json?.msg || `服务器错误（HTTP ${res.status}，${method} ${path}）`);
  }

  const json: ApiResponse<T> = await res.json();

  if (json.code !== 200) {
    throw new Error(json.msg || '请求失败');
  }

  return json.data;
}

/** POST 请求 */
function post<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** GET 请求 */
function get<T>(path: string, options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<T> {
  return request<T>(path, { method: 'GET', ...options });
}

/** PUT 请求 */
function put<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PUT',
    body: body ? JSON.stringify(body) : undefined,
  });
}

/** DELETE 请求 */
function del<T>(path: string): Promise<T> {
  return request<T>(path, { method: 'DELETE' });
}

/** PATCH 请求 */
export function patch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: 'PATCH',
    body: body ? JSON.stringify(body) : undefined,
  });
}

// ============ 系统信息 API（无需登录） ============
export const systemApi = {
  health: () => get<SystemInfo>('/chat/health'),
};

// ============ 鉴权 API ============

export const authApi = {
  register: (data: { username: string; email: string; password: string; qq?: string; email_code: string }) =>
    post<AuthResult>('/chat/register', data),

  login: (data: { account: string; password: string }) =>
    post<AuthResult>('/chat/login', data),

  profile: () => get<UserInfo>('/chat/profile'),

  /** 发送邮箱注册验证码（公开接口；成功返回重发冷却秒数，60 秒冷却 + 每小时 5 条限流） */
  sendEmailCode: (email: string) =>
    post<{ resend_interval?: number }>('/chat/email/sendCode', { email }),
};

// ============ 用户 API ============

export const userApi = {
  updateProfile: (data: {
    bio: string;
    avatar: string;
    qq?: string;
    gender?: string;
    city?: string;
    motto?: string;
    birthday?: string;
    age?: number;
    profile_visible?: number;
  }) => put<UserInfo>('/chat/user/profile', data),

  updatePassword: (data: { old_password: string; new_password: string }) =>
    put<null>('/chat/user/password', data),

  getOtherProfile: (username: string) =>
    get<UserInfo>(`/chat/user/profile/${encodeURIComponent(username)}`),

  updateProfileVisible: (visible: boolean) =>
    put<{ profile_visible: number }>('/chat/user/profile/visible', { profile_visible: visible ? 1 : 0 }),
};

// ============ 聊天室 API ============

export const roomApi = {
  list: (keyword = '') =>
    get<Room[]>(`/chat/rooms${keyword ? `?keyword=${encodeURIComponent(keyword)}` : ''}`),

  detail: (id: number) => get<Room>(`/chat/rooms/${id}`),

  create: (data: {
    name: string;
    description: string;
    type: string;
    invite_user_ids?: number[];
  }) => post<Room>('/chat/rooms', data),

  update: (id: number, data: { name?: string; description?: string; type?: string }) =>
    put<Room>(`/chat/rooms/${id}`, data),

  join: (id: number) => post<null>(`/chat/rooms/${id}/join`),

  leave: (id: number) => post<null>(`/chat/rooms/${id}/leave`),

  members: (id: number) => get<RoomMember[]>(`/chat/rooms/${id}/members`),

  transfer: (id: number, newOwnerId: number) =>
    post<null>(`/chat/rooms/${id}/transfer`, { new_owner_id: newOwnerId }),

  setAdmin: (id: number, userId: number, isAdmin: boolean) =>
    post<null>(`/chat/rooms/${id}/admin`, { user_id: userId, is_admin: isAdmin }),

  invite: (id: number, userIds: number[]) =>
    post<{ invited: number }>(`/chat/rooms/${id}/invite`, { user_ids: userIds }),

  kick: (id: number, userId: number) =>
    post<null>(`/chat/rooms/${id}/kick`, { user_id: userId }),

  batchKick: (id: number, userIds: number[]) =>
    post<{ kicked: number }>(`/chat/rooms/${id}/batch-kick`, { user_ids: userIds }),

  batchSetAdmin: (id: number, userIds: number[], isAdmin: boolean) =>
    post<{ changed: number }>(`/chat/rooms/${id}/batch-admin`, { user_ids: userIds, is_admin: isAdmin }),
};

// ============ 消息 API ============

export const messageApi = {
  list: (roomId: number, params: { after_id?: number; before_id?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params.after_id) query.set('after_id', String(params.after_id));
    if (params.before_id) query.set('before_id', String(params.before_id));
    if (params.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    // 房间消息兼作长轮询（after_id 增量拉取），放宽超时
    return get<ChatMessage[]>(`/chat/rooms/${roomId}/messages${qs ? `?${qs}` : ''}`, { timeoutMs: 40000 });
  },

  /** 长轮询：后端挂起最长 20s（GET_LOCK 写事件唤醒），至多返回一条新消息；前端拿到响应立即发起下一轮 */
  poll: (roomId: number, lastId: number, signal?: AbortSignal) =>
    get<{ last_id: number; message: ChatMessage | null; waited: number; timeout?: boolean }>(
      `/chat/rooms/${roomId}/poll?last_id=${lastId}&timeout=20`,
      { timeoutMs: 40000, signal },
    ),

  send: (roomId: number, data: { content: string; type: string; reply_to?: number }) =>
    post<ChatMessage>(`/chat/rooms/${roomId}/messages`, data),

  react: (roomId: number, msgId: number, emoji: string) =>
    post<{ reacted: boolean; reactions: MessageReaction[] }>(
      `/chat/rooms/${roomId}/messages/${msgId}/react`,
      { emoji },
    ),

  report: (roomId: number, msgId: number, reason: string) =>
    post<ReportResult>(`/chat/rooms/${roomId}/messages/${msgId}/report`, { reason }),

  heartbeat: () => post<{ time: number }>('/chat/heartbeat'),
};

// ============ 文件上传 API（chat 应用） ============

/** 图片上传结果：url 为 Pan 外链（https://pan.met.cc.cd/down.php/{hash}.{ext}），可直接入库/展示 */
export interface ImageUploadResult {
  url: string;
  pan_id?: string;
  hash?: string;
}

export const chatApi = {
  /**
   * 图片上传：POST /chat/upload/image（multipart 字段 file，需 Bearer JWT 登录态）。
   * 白名单 jpg/jpeg/png/webp/gif，≤10MB；422=校验失败，502=Pan 转发失败（request 层已转为 Error）。
   * 前端严禁直连 Pan API——上传一律走本端点。
   */
  uploadImage: (file: File, signal?: AbortSignal) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<ImageUploadResult>('/chat/upload/image', {
      method: 'POST',
      body: fd,
      timeoutMs: 60000, // 上传 + Pan 转发可能慢，放宽默认 15s
      signal,
    });
  },
};

// ============ 关注 API ============

export const followApi = {
  follow: (userId: number) =>
    post<FollowResult>(`/chat/follows/${userId}`),

  unfollow: (userId: number) =>
    del<FollowResult>(`/chat/follows/${userId}`),

  status: (userId: number) =>
    get<FollowStatus>(`/chat/follows/${userId}/status`),
};

// ============ 通讯录 API ============

export const contactApi = {
  list: (type: 'following' | 'followers' | 'mutual') =>
    get<ContactUser[]>(`/chat/contacts?type=${type}`),

  search: (keyword: string) =>
    get<ContactUser[]>(`/chat/users/search?keyword=${encodeURIComponent(keyword)}`),
};

// ============ 用户备注 API ============
export const aliasApi = {
  set: (targetUserId: number, alias: string) =>
    post<{ alias: string }>('/chat/user/alias', { target_user_id: targetUserId, alias }),

  list: () =>
    get<{ target_user_id: number; alias: string }[]>('/chat/user/aliases'),

  delete: (targetUserId: number) =>
    del<null>(`/chat/user/alias/${targetUserId}`),
};

// ============ 私聊 API ============

export const conversationApi = {
  list: () => get<Conversation[]>('/chat/conversations', { timeoutMs: 8000 }),

  create: (userId: number) =>
    post<ConversationCreateResult>('/chat/conversations', { user_id: userId }),

  messages: (convId: number, params: { after_id?: number; before_id?: number; limit?: number }) => {
    const query = new URLSearchParams();
    if (params.after_id) query.set('after_id', String(params.after_id));
    if (params.before_id) query.set('before_id', String(params.before_id));
    if (params.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    // 私聊消息兼作长轮询（after_id 增量拉取），放宽超时
    return get<PrivateMessage[]>(`/chat/conversations/${convId}/messages${qs ? `?${qs}` : ''}`, { timeoutMs: 40000 });
  },

  /** 长轮询：后端挂起最长 20s，至多返回一条对方新消息（不重推自己发的）；前端拿到响应立即发起下一轮 */
  poll: (convId: number, lastId: number, signal?: AbortSignal) =>
    get<{ last_id: number; message: PrivateMessage | null; waited: number; timeout?: boolean }>(
      `/chat/conversations/${convId}/poll?last_id=${lastId}&timeout=20`,
      { timeoutMs: 40000, signal },
    ),

  /** 全局私聊长轮询：一次拉取我参与的所有会话中 id > lastId 的新消息（增量游标，单次 ≤50 条，
   *  超出部分下一轮继续拉）。后端挂起最长 20s，有新消息立即返回；前端拿到响应立即发起下一轮 */
  pollAll: (lastId: number, signal?: AbortSignal) =>
    get<{ last_id: number; messages: PrivateMessage[]; waited: number; timeout?: boolean }>(
      `/chat/conversations/poll-all?last_id=${lastId}&timeout=20`,
      { timeoutMs: 40000, signal },
    ),

  /** 标记会话已读：清未读徽标（后端持久化已读游标，列表刷新后未读不复活） */
  markRead: (convId: number) =>
    post<{ marked: number }>(`/chat/conversations/${convId}/read`),

  send: (convId: number, data: { content: string; type: string; reply_to?: number }) =>
    post<PrivateMessage>(`/chat/conversations/${convId}/messages`, data),

  react: (convId: number, msgId: number, emoji: string) =>
    post<{ reacted: boolean; reactions: MessageReaction[] }>(
      `/chat/conversations/${convId}/messages/${msgId}/react`,
      { emoji },
    ),

  report: (convId: number, msgId: number, reason: string) =>
    post<ReportResult>(`/chat/conversations/${convId}/messages/${msgId}/report`, { reason }),
};

// ============ 表白墙 API ============

export const confessionApi = {
  list: (page = 1, options?: { search?: string; sort?: string }) => {
    const params = new URLSearchParams({ page: String(page), per_page: '20' });
    if (options?.search) params.set('search', options.search);
    if (options?.sort) params.set('sort', options.sort);
    return get<PaginatedData<Confession>>(`/chat/confessions?${params.toString()}`);
  },

  create: (data: { content: string; target_name: string; anonymous: boolean; theme?: string; bg_type?: string; bg_color?: string; bg_svg?: string }) =>
    post<{ id: number }>('/chat/confessions', data),

  like: (slug: string) =>
    post<{ liked: boolean; like_count: number }>(`/chat/confessions/${encodeURIComponent(slug)}/like`),

  bookmark: (slug: string) =>
    post<{ bookmarked: boolean; bookmark_count: number }>(`/chat/confessions/${encodeURIComponent(slug)}/bookmark`),

  bookmarks: (page = 1) =>
    get<PaginatedData<Confession>>(`/chat/confessions/bookmarks?page=${page}&per_page=20`),
  mine: (page = 1, options?: { per_page?: number }) =>
    get<PaginatedData<Confession & { status_label: string; create_time_fmt: string }>>(
      `/chat/confessions/mine?page=${page}${options?.per_page ? `&per_page=${options.per_page}` : ''}`,
    ),

  ranking: (type: string = 'likes', limit: number = 10) =>
    get<Confession[]>(`/chat/confessions/ranking?type=${type}&limit=${limit}`),

  detail: (slug: string) =>
    get<Confession & { comments: ConfessionComment[] }>(`/chat/confessions/${encodeURIComponent(slug)}`),

  comments: (slug: string, page = 1) =>
    get<PaginatedData<ConfessionComment>>(`/chat/confessions/${encodeURIComponent(slug)}/comments?page=${page}&per_page=20`),

  addComment: (slug: string, content: string) =>
    post<{ create_time: number }>(`/chat/confessions/${encodeURIComponent(slug)}/comments`, { content }),

  delete: (slug: string) =>
    del<null>(`/chat/confessions/${encodeURIComponent(slug)}`),

  report: (slug: string, reason: string) =>
    post<{ id: number }>(`/chat/confessions/${encodeURIComponent(slug)}/report`, { reason }),

  // 自定义墙
  myWall: () => get<any[]>('/chat/confessions/wall/my'),
  placeOnWall: (data: { confession_id: number; row: number; col: number; bg_type: string; bg_color: string; bg_svg: string }) =>
    post<null>('/chat/confessions/wall/place', data),
  emptyPositions: (rows: number = 5, cols: number = 5) =>
    get<{ row: number; col: number }[]>(`/chat/confessions/wall/empty-positions?rows=${rows}&cols=${cols}`),
  moveOnWall: (data: { from_row: number; from_col: number; to_row: number; to_col: number }) =>
    patch<null>('/chat/confessions/wall/move', data),

  // QR码
  /** 分享二维码：走 getApiBaseUrl()（开发为同源经 Vite 代理 / 生产为 hug.met.cc.cd），
   *  并带上前端 origin（base_url）让后端把二维码编码为「前端可访问的 SPA 域名 +
   *  /confessions/{slug}」。不能用裸相对路径——生产前后端不同源时相对路径会打到
   *  前端静态服务器（无 PHP）→ SPA 回退返回 HTML → 图片解码失败。 */
  qrCode: (slug: string) => {
    const base = typeof window !== 'undefined' ? window.location.origin : '';
    const originParam = encodeURIComponent(base);
    return `${getApiBaseUrl()}/chat/qrcode/confession/${encodeURIComponent(slug)}?base_url=${originParam}`;
  },
};

// ============ 积分 / 签到 API ============
export const pointsApi = {
  getPoints: () =>
    get<{
      points: number;
      exp: number;
      level: number;
      exp_to_next: number;
      sign_in_streak: number;
      last_sign_in_date: string;
      signed_today: boolean;
      today_max_points: number;
    }>('/chat/user/points'),

  signin: () =>
    post<{
      points_earned: number;
      exp_earned: number;
      streak: number;
      new_level: number;
      signed_today: boolean;
    }>('/chat/user/signin'),

  pointsHistory: (page = 1) =>
    get<PaginatedData<{
      id: number;
      change_points: number;
      change_exp: number;
      type: string;
      ref_id: number;
      remark: string;
      create_time: number;
      create_time_fmt: string;
    }>>(`/chat/user/points/history?page=${page}&per_page=20`),

  signinHistory: () =>
    get<{ sign_date: string; points_earned: number }[]>('/chat/user/signin/history'),
};

// ============ 漂流瓶 API ============

export const bottleApi = {
  save: (data: { content: string; target: string }) =>
    post<{ id: number }>('/chat/bottles', data),

  mine: (page = 1) =>
    get<PaginatedData<Bottle>>(`/chat/bottles/mine?page=${page}&per_page=20`),

  pick: () =>
    post<Bottle & { replies: BottleReply[]; author_username: string; author_avatar: string; create_time_fmt: string }>(
      '/chat/bottles/pick'
    ),

  reply: (id: number, content: string) =>
    post<{ create_time: number }>(`/chat/bottles/${id}/reply`, { content }),

  delete: (id: number) =>
    del<null>(`/chat/bottles/${id}`),
};

// ============ AI 广场 API ============
export const aiApi = {
  // 获取 AI 配置
  config: () => get<AiConfig>('/chat/ai/config'),

  // 创建新会话
  createChat: (mode: 'fast' | 'professional') =>
    post<{ id: number }>('/chat/ai/chats', { mode }),

  // 获取会话列表（includeArchived=true 时附带已归档，行含 pinned/status/title_locked，排序 pinned DESC + update_time DESC）
  listChats: (includeArchived = false) =>
    get<AiChat[]>(`/chat/ai/chats${includeArchived ? '?include_archived=1' : ''}`),

  // 获取会话详情（含消息，每条消息含 feedback/failed/variant_of；status 为数字 0/1）
  getChat: (id: number) =>
    get<{ title: string; mode: string; deep_thinking: number; status?: number | string; title_locked?: number; messages: AiMsg[] }>(`/chat/ai/chats/${id}`),

  // 删除会话
  deleteChat: (id: number) => del<null>(`/chat/ai/chats/${id}`),

  // 重命名会话（后端自动 title_locked=1，之后自动标题不再覆盖）
  renameChat: (id: number, title: string) =>
    put<null>(`/chat/ai/chats/${id}`, { title }),

  // ===== P0+P1 新增：会话管理 =====

  // 置顶 / 取消置顶
  pinChat: (id: number, pinned: boolean) =>
    post<null>(`/chat/ai/chats/${id}/pin`, { pinned }),

  // 归档 / 恢复（status: 'active' | 'archived'）
  setChatStatus: (id: number, status: 'active' | 'archived') =>
    post<null>(`/chat/ai/chats/${id}/status`, { status }),

  // 复制会话（返回新会话 id）
  duplicateChat: (id: number) =>
    post<{ id: number }>(`/chat/ai/chats/${id}/duplicate`),

  // 清空会话消息（不可恢复）
  clearChat: (id: number) => post<null>(`/chat/ai/chats/${id}/clear`),

  // 生成自动标题（null=已锁定或消息不足/上游不可用）
  generateTitle: (id: number) =>
    post<{ title: string | null }>(`/chat/ai/chats/${id}/generate-title`),

  // 消息反馈（feedback: 0 无 / 1 赞 / 2 踩）
  setMsgFeedback: (chatId: number, msgId: number, feedback: 0 | 1 | 2) =>
    post<null>(`/chat/ai/chats/${chatId}/messages/${msgId}/feedback`, { feedback }),

  // 配额仪表盘
  dashboard: () => get<AiDashboard>('/chat/ai/dashboard'),

  // 流式聊天（convId>0 时写入指定会话，否则后端新建会话）
  // 内置 60s 超时（AI 上游 AI_REQUEST_TIMEOUT=90s 留 30s 缓冲），防后端挂起拖垮前端
  // 可选 streamOptions：regenerate（再生成，原消息保留新回复 variant_of>0）/ retry（重发最近 failed=1 行，原地修复）
  streamChat: async (
    messages: AiMsg[],
    mode: string,
    deepThinking: boolean,
    convId?: number,
    streamOptions?: { regenerate?: boolean; retry?: boolean; msgId?: number },
  ): Promise<ReadableStream<Uint8Array> | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    let res: Response;
    try {
      const body: Record<string, unknown> = {
        messages,
        mode,
        deep_thinking: deepThinking ? 1 : 0,
        conv_id: convId && convId > 0 ? convId : 0,
      };
      if (streamOptions?.regenerate) {
        body.regenerate = 1;
        body.msg_id = streamOptions.msgId;
      } else if (streamOptions?.retry) {
        body.retry = 1;
      }
      res = await fetch(`${getApiBaseUrl()}/chat/ai/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (e) {
      clearTimeout(timer);
      if (controller.signal.aborted) throw new Error('AI 响应超时（60s），请稍后再试');
      throw describeNetworkError(e, 'POST', `${getApiBaseUrl()}/chat/ai/chat/stream`);
    }
    clearTimeout(timer);
    // SSE 开启前的校验错误：HTTP 200 + body JSON（code 400/404）或 !res.ok + JSON。
    // 成功时 content-type 为 text/event-stream；其余情况解析 JSON 错误体并抛出 msg。
    const contentType = res.headers.get('Content-Type') || '';
    if (contentType.includes('application/json') || !res.ok) {
      let json: { code?: number; msg?: string } | null = null;
      try { json = await res.json(); } catch { json = null; }
      if (json && json.code !== 200) throw new Error(json.msg || `AI 服务错误 (code ${json.code})`);
      if (!res.ok) throw new Error(`AI 服务返回 HTTP ${res.status}`);
      return null; // 200 + 空 JSON：无可读流
    }
    return res.body || null;
  },

  // 非流式聊天（用于标题生成等）
  chat: (data: { conv_id: number; messages: AiMsg[]; mode: string; deep_thinking: boolean }) =>
    post<{ content: string; usage: unknown; conv_id: number }>('/chat/ai/chat', data),

  // AI 私聊（融入私聊系统）
  privateChats: () => get<any[]>('/chat/ai/private/chats'),
  createPrivateChat: () => post<any>('/chat/ai/private/chats', {}),
  getPrivateMessages: (id: number) =>
    get<any[]>(`/chat/ai/private/chats/${id}/messages`),
  sendPrivateMessage: (id: number, content: string) =>
    post<any>(`/chat/ai/private/chats/${id}/messages`, { content }),
};

// ============ 管理后台 API ============

/** 管理员请求头：显式注入管理员 Authorization（request() 会尊重调用方传入的头） */
function adminHeaders(): Record<string, string> {
  const t = getAdminToken();
  return t ? { Authorization: `Bearer ${t}` } : {};
}

function adminGet<T>(path: string, params?: Record<string, unknown>): Promise<T> {
  const qs = params
    ? Object.entries(params)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(
          ([k, v]) =>
            `${encodeURIComponent(k)}=${encodeURIComponent(String(v as string | number | boolean))}`,
        )
        .join('&')
    : '';
  return request<T>(`/chat/admin${path}${qs ? `?${qs}` : ''}`, {
    method: 'GET',
    headers: adminHeaders(),
  });
}
function adminPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(`/chat/admin${path}`, {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
    headers: adminHeaders(),
  });
}
function adminDelete<T>(path: string): Promise<T> {
  return request<T>(`/chat/admin${path}`, {
    method: 'DELETE',
    headers: adminHeaders(),
  });
}

// ===== 治理：举报审批 / Bug 反馈（AdminGovController，AdminAuth 保护） =====

/** 举报列表行（type=message → 消息举报；type=confession → 表白墙举报） */
export interface GovReportItem {
  id: number;
  reporter_id?: number;
  reporter_username: string;
  user_id?: number;
  target_id?: number;
  scope?: string;
  confession_id?: number;
  reason: string;
  reason_short?: string;
  status: number;
  status_label: string;
  handler_id?: number;
  handler_username?: string;
  handle_time_fmt?: string;
  handle_note?: string;
  /** message 类型：被举报消息内容摘要（已隐藏/已删除为占位文案） */
  target_content_short?: string;
  /** confession 类型：被举报表白正文 */
  target_content?: string;
  target_status?: number;
  target_status_label?: string;
  create_time_fmt: string;
}

/** 综合反馈列表行（type=user_report/bug/feature） */
export interface GovFeedbackItem {
  id: number;
  type: 'user_report' | 'bug' | 'feature';
  type_label: string;
  reporter_id: number;
  reporter_username: string;
  target_user_id?: number;
  target_username?: string;
  context_type?: string;
  context_id?: number;
  reason?: string;
  detail?: string;
  evidence: Record<string, unknown>[];
  status: number;
  status_label: string;
  handle_note?: string;
  create_time_fmt: string;
}

export const adminApi = {
  // 仪表盘
  stats: () => adminGet<AdminStats>('/stats'),
  trend: (p?: {
    range?: '7d' | '30d' | '180d' | '365d' | 'all' | 'custom';
    from?: string;
    to?: string;
  }) => adminGet<TrendPoint[]>('/stats/trend', p),

  /** 管理仪表盘聚合端点：一次返回三行布局（KPI/趋势分布/治理异常/活动流）全部数据，首屏单请求 */
  dashboard: () => adminGet<DashboardData>('/dashboard'),

  // 用户
  users: (p: { page?: number; per_page?: number; keyword?: string; status?: string }) =>
    adminGet<AdminPaginated<AdminUser>>('/users', p),
  createUser: (d: { username: string; email: string; password?: string; role?: string }) =>
    adminPost<{ id: number }>('/users', d),
  updateUser: (id: number, d: Partial<AdminUser> & { password?: string }) =>
    adminPost<AdminUser>(`/users/${id}`, d),

  // 房间
  rooms: (p: { page?: number; per_page?: number; keyword?: string; type?: string }) =>
    adminGet<AdminPaginated<AdminRoom>>('/rooms', p),
  updateRoom: (id: number, d: Partial<AdminRoom> & { owner_id?: number; status?: number }) =>
    adminPost<AdminRoom>(`/rooms/${id}`, d),
  deleteRoom: (id: number) => adminDelete<null>(`/rooms/${id}`),

  // 消息
  messages: (p: { page?: number; per_page?: number; scope?: string }) =>
    adminGet<AdminPaginated<AdminMessage>>('/messages', p),
  deleteMessage: (id: number, scope: 'room' | 'private') =>
    adminDelete<null>(`/messages/${id}?scope=${scope}`),

  // 表白墙管理
  confessions: (p: { page?: number; per_page?: number; status?: string }) =>
    adminGet<AdminPaginated<Omit<Confession, 'status'> & { username: string; user_avatar: string; status_label: string; content_short: string; status: number }>>('/confessions', p),
  updateConfession: (id: number, action: 'approve' | 'reject') =>
    adminPost<null>(`/confessions/${id}`, { action }),

  // AI 广场管理
  aiStats: () => adminGet<AdminAiStats>('/ai/stats'),
  aiChats: (p: { page?: number; per_page?: number; keyword?: string; user_id?: number }) =>
    adminGet<AdminPaginated<AdminAiChat>>('/ai/chats', p),
  deleteAiChat: (id: number) => adminDelete<null>(`/ai/chats/${id}`),

  // AI 模型配置（管理端微调：读取/保存/连通性测试）
  aiConfig: {
    // 获取当前生效配置（脱敏）
    get: () => adminGet<AdminAiConfig>('/ai/config'),
    // 保存配置（白名单字段；api_key 空串=回落 .env）
    save: (d: AdminAiConfigSave) => adminPost<AdminAiConfig>('/ai/config', d),
    // 测试连通性：use_form=true 时传表单当前值（不落库），api_key 留空=用当前生效 key
    test: (d?: { use_form?: boolean } & AdminAiConfigSave) =>
      adminPost<AdminAiConfigTest>('/ai/config/test', d ?? {}),
  },

  // 公告（公开读取 / 管理员保存）
  getNotice: () => get<AdminNotice>('/chat/notice'),
  saveNotice: (content: string) => adminPost<null>('/notice', { content }),

  // 治理：举报审批
  govReports: (p: {
    type?: 'message' | 'confession';
    status?: string;
    page?: number;
    per_page?: number;
  }) => adminGet<AdminPaginated<GovReportItem>>('/gov/reports', p as Record<string, unknown>),
  handleGovReport: (
    type: 'message' | 'confession',
    id: number,
    d: { action: 'approve' | 'reject'; note?: string },
  ) => adminPost<null>(`/gov/reports/${type}/${id}/handle`, d),

  // 治理：Bug 反馈
  govFeedbacks: (p: { type?: string; status?: string; page?: number; per_page?: number }) =>
    adminGet<AdminPaginated<GovFeedbackItem>>('/gov/feedbacks', p as Record<string, unknown>),
  setGovFeedbackStatus: (id: number, d: { status: 'resolved' | 'open'; note?: string }) =>
    adminPost<null>(`/gov/feedbacks/${id}/status`, d),
};

// ============================================================
// 朋友圈 API
// ============================================================
export const momentApi = {
  moments: (params?: { user_id?: number; last_id?: number; limit?: number }) => {
    const qs = params ? Object.entries(params as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&') : '';
    return get<Moment[]>(`/moments${qs ? '?' + qs : ''}`);
  },
  momentsDetail: (id: number) => get<Moment>(`/moments/${id}`),
  momentsSave: (data: { content: string; images?: string[]; privacy?: string }) =>
    post<MomentSaveResult>('/moments', data),
  momentsLike: (id: number) => post<{ liked: boolean; like_count: number }>(`/moments/${id}/like`, {}),
  momentsComment: (id: number, data: { content: string; reply_to_id?: number }) =>
    post<MomentComment>(`/moments/${id}/comments`, data),
  momentsDelete: (id: number) => del<null>(`/moments/${id}`),
  momentsMine: (params?: { last_id?: number; limit?: number }) => {
    const qs = params ? Object.entries(params as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&') : '';
    return get<Moment[]>(`/moments/mine${qs ? '?' + qs : ''}`);
  },
};

// ============================================================
// 插件系统 API
// ============================================================
export interface PluginInfo {
  id: number;
  slug: string;
  name: string;
  description: string;
  version: string;
  author: string;
  icon: string;
  color: string;
  route_path: string;
  status: number;
  sort_order: number;
  config: Record<string, unknown>;
}

export const pluginApi = {
  list: () => get<PluginInfo[]>('/chat/plugins'),
  detail: (slug: string) => get<any>(`/chat/plugins/${slug}`),
  saveConfig: (slug: string, config: Record<string, unknown>) =>
    put<null>(`/chat/plugins/${slug}/config`, config),
  /**
   * 从本地文件安装插件（中档降级版）。
    * POST /chat/admin/plugins/install，slug 可空 = 扫描全部 app/plugin/ 目录下的 plugin.json。
   * 后端未部署时返回 404，调用方显示「安装功能尚未部署」提示。
   * 使用 admin token 鉴权。
   */
  installFromLocal: (slug?: string) => {
    const body = slug ? { slug } : {};
    return adminPost<{ installed: string[]; skipped?: string[] }>('/plugins/install', body);
  },
};

// ============================================================
// 游戏中心 API
// ============================================================
export interface GameInfo {
  slug: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  difficulty: string[];
}

export interface GameLeaderboardItem {
  id: number;
  user_id: number;
  score: number;
  level: number;
  time_used: number;
  username: string;
  avatar: string;
}

export const gameApi = {
  list: () => get<GameInfo[]>('/chat/plugins/games'),
  leaderboard: (slug: string, params?: { page?: number; limit?: number }) => {
    const qs = params ? Object.entries(params as Record<string, unknown>)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
      .join('&') : '';
    return get<{ items: GameLeaderboardItem[]; pagination: any }>(`/chat/plugins/games/${slug}/leaderboard${qs ? '?' + qs : ''}`);
  },
  submitScore: (slug: string, data: { score: number; level?: number; time_used?: number; metadata?: any }) =>
    post<{ score: number; points_earned: number; rank: number }>(`/chat/plugins/games/${slug}/score`, data),
  generateSudoku: (difficulty = 'medium') =>
    get<{ puzzle: number[][]; difficulty: string }>(`/chat/plugins/games/sudoku/generate?difficulty=${difficulty}`),
  memoryCardsState: (difficulty = 'easy') =>
    get<{ cards: string[]; pairs: number; difficulty: string }>(`/chat/plugins/games/memory_cards/state?difficulty=${difficulty}`),
  generateNumberGuess: () =>
    get<{ max_attempts: number }>(`/chat/plugins/games/number_guess/generate`),
  // 服务端逐次判定（答案不下发）：bulls=位置对，cows=数字对位置错
  numberGuessCheck: (guess: string) =>
    post<{ bulls: number; cows: number; attempts: number; max_attempts: number; won: boolean }>(
      '/chat/plugins/games/number_guess/guess', { guess }),
};

// ============================================================
// 礼物系统 API
// ============================================================
export interface GiftInfo {
  id: string;
  name: string;
  cost: number;
  icon: string;
  description: string;
}

export const giftApi = {
  list: () => get<GiftInfo[]>('/chat/plugins/gifts'),
  send: (data: { target_id: number; gift_id: string; quantity: number }) =>
    post<{ gift_id: string; quantity: number; cost: number }>('/chat/plugins/gifts/send', data),
  wall: (userId: number) => get<any[]>(`/chat/plugins/gifts/wall/${userId}`),
};

// ============================================================
// 表情包搜索 API（外部 xiaoapi 代理 + 后端 60s 缓存，免鉴权）
// 两级策略：后端代理失败（宿主禁 cURL / 网络）→ 前端直连 xiaoapi 降级
// （该 API 免 Key 且 CORS 开放，契约与后端代理一致）
// ============================================================
export interface MemeItem {
  url: string;
  width: number | null;
  height: number | null;
  size: number | null;
}

export interface MemeSearchResult {
  list: MemeItem[];
  total: number;
  page: number;
  num: number;
}

// 直连降级 60s 内存缓存（同关键词+页码+条数）
const memeDirectCache = new Map<string, { at: number; result: MemeSearchResult }>();
const MEME_DIRECT_TTL = 60_000;

async function memeDirectSearch(msg: string, page: number, num: number): Promise<MemeSearchResult> {
  const key = `${msg}|${page}|${num}`;
  const hit = memeDirectCache.get(key);
  if (hit && Date.now() - hit.at < MEME_DIRECT_TTL) return hit.result;

  const qs = `msg=${encodeURIComponent(msg)}&page=${page}&num=${num}`;
  let res: Response;
  try {
    res = await fetch(`https://xiaoapi.cn/v1/meme.php?${qs}`, {
      signal: AbortSignal.timeout(10_000),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'TimeoutError') {
      throw new Error('表情包直连超时（10s，xiaoapi.cn 无响应）');
    }
    throw describeNetworkError(e, 'GET', 'https://xiaoapi.cn/v1/meme.php');
  }
  if (!res.ok) throw new Error(`表情包直连失败（HTTP ${res.status}）`);
  const j = await res.json();
  if (j?.code !== 200 || !Array.isArray(j?.data)) throw new Error('表情包直连返回异常');
  const rows: unknown[] = Array.isArray(j.data) ? (j.data as unknown[]) : [];
  const list: MemeItem[] = rows
    .filter((row): row is Record<string, unknown> => !!row && typeof row === 'object')
    .map((row) => ({
      url: typeof row.img_url === 'string' ? row.img_url : '',
      width: typeof row.img_width === 'number' ? row.img_width : null,
      height: typeof row.img_height === 'number' ? row.img_height : null,
      size: typeof row.img_size === 'number' ? row.img_size : null,
    }))
    .filter((m) => m.url !== '');
  const result: MemeSearchResult = { list, total: page * num, page, num };
  memeDirectCache.set(key, { at: Date.now(), result });
  return result;
}

export const memeApi = {
  /**
   * 搜索表情包（msg 1-50 字符）。
   * 首选后端代理（60s 文件缓存 + 参数白名单）；失败（宿主禁 cURL / 网络异常 /
   * code!==200）自动降级前端直连 xiaoapi（免 Key、CORS 开放，60s 内存缓存）。
   */
  search: async (msg: string, page = 1, num = 20): Promise<MemeSearchResult> => {
    try {
      return await get<MemeSearchResult>(
        `/meme/search?msg=${encodeURIComponent(msg)}&page=${page}&num=${num}`,
        { timeoutMs: 15000 },
      );
    } catch {
      // 后端不可用（500/网络/CORS）→ 直连降级
      return memeDirectSearch(msg, page, num);
    }
  },
};


// ============================================================
// 群聊 API（严格管理：审批入群 / 角色 / 禁言 / 转让 / 解散）
// ============================================================
import type { GroupInfo, GroupMember, GroupRequest } from '../types';

export const groupApi = {
  list: () => get<{ my: GroupInfo[]; discover: GroupInfo[] }>('/chat/groups'),
  create: (data: { name: string; description?: string }) =>
    post<{ id: number }>('/chat/groups', data),
  detail: (id: number) => get<GroupInfo>(`/chat/groups/${id}`),
  members: (id: number) => get<GroupMember[]>(`/chat/groups/${id}/members`),
  join: (id: number, message = '') =>
    post<{ pending?: boolean; joined?: boolean }>(`/chat/groups/${id}/join`, { message }),
  quit: (id: number) => post<null>(`/chat/groups/${id}/quit`),
  requests: (id: number) => get<GroupRequest[]>(`/chat/groups/${id}/requests`),
  review: (id: number, requestId: number, action: 'approve' | 'reject') =>
    post<null>(`/chat/groups/${id}/requests/${requestId}/review`, { action }),
  mute: (id: number, userId: number, muted: boolean) =>
    post<null>(`/chat/groups/${id}/mute`, { user_id: userId, muted }),
  kick: (id: number, userId: number) =>
    post<null>(`/chat/groups/${id}/kick`, { user_id: userId }),
  transfer: (id: number, userId: number) =>
    post<null>(`/chat/groups/${id}/transfer`, { user_id: userId }),
  dissolve: (id: number) => post<null>(`/chat/groups/${id}/dissolve`),
  setAnnouncement: (id: number, content: string) =>
    post<null>(`/chat/groups/${id}/announcement`, { content }),
  messages: (id: number, params: { before_id?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.before_id) qs.set('before_id', String(params.before_id));
    if (params.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return get<ChatMessage[]>(`/chat/groups/${id}/messages${q ? '?' + q : ''}`);
  },
  send: (id: number, data: { content: string; type?: string; reply_to?: number }) =>
    post<ChatMessage>(`/chat/groups/${id}/messages`, data),
  poll: (id: number, afterId: number) =>
    get<{ messages: ChatMessage[] }>(`/chat/groups/${id}/poll?after_id=${afterId}`, { timeoutMs: 40000 }),
};

// ============================================================
// 商城 API（学校商城 / 校区商城 / 小卖部，积分兑换）
// ============================================================
import type { ShopItem, ShopOrder } from '../types';

export type ShopScope = 'school' | 'campus' | 'tuckshop';

export const shopApi = {
  items: (scope: ShopScope) =>
    get<{ items: ShopItem[]; balance: number }>(`/chat/shop/items?scope=${scope}`),
  buy: (itemId: number, quantity = 1) =>
    post<{ order_id: number; balance: number; message: string }>('/chat/shop/buy', {
      item_id: itemId,
      quantity,
    }),
  orders: (page = 1, perPage = 20) =>
    get<{
      items: ShopOrder[];
      pagination: { current_page: number; last_page: number; per_page: number; total: number };
    }>(`/chat/shop/orders?page=${page}&per_page=${perPage}`),
};

// ============================================================
// ZeroTalk 借鉴功能：撤回 / 搜索 / 拉黑 / 通知 / MBTI / 注销
// ============================================================

export interface SearchResultItem {
  id: number;
  user_id: number;
  username: string;
  avatar: string;
  content: string;
  type: string;
  create_time: number;
  create_time_fmt: string;
  is_self: boolean;
}

export interface NotificationItem {
  id: number;
  type: string;
  content: string;
  is_read: number;
  create_time: number;
  create_time_fmt: string;
}

export interface BlockItem {
  user_id: number;
  username: string;
  avatar: string;
  create_time_fmt: string;
}

export interface MbtiQuestion {
  id: number;
  text: string;
}

export const socialApi = {
  /** 撤回聊天室消息（2 分钟内） */
  recallRoomMessage: (roomId: number, msgId: number) =>
    post<{ id: number }>(`/chat/rooms/${roomId}/messages/${msgId}/recall`, {}),

  /** 撤回私聊消息（2 分钟内） */
  recallPrivateMessage: (convId: number, msgId: number) =>
    post<{ id: number }>(`/chat/conversations/${convId}/messages/${msgId}/recall`, {}),

  /** 房间内消息搜索 */
  searchRoomMessages: (roomId: number, keyword: string) =>
    get<{ keyword: string; total: number; results: SearchResultItem[] }>(
      `/chat/rooms/${roomId}/messages/search?keyword=${encodeURIComponent(keyword)}`
    ),

  /** 私聊消息搜索 */
  searchConvMessages: (convId: number, keyword: string) =>
    get<{ keyword: string; total: number; results: SearchResultItem[] }>(
      `/chat/conversations/${convId}/messages/search?keyword=${encodeURIComponent(keyword)}`
    ),

  /** 拍一拍对方（message 为后端返回的真实消息对象，前端按真实 id 插入以避免重复） */
  pat: (convId: number) =>
    post<{ pat_time: number; message?: PrivateMessage }>(`/chat/conversations/${convId}/pat`, {}),

  /** 拉黑 / 解除 / 列表 */
  block: (userId: number) => post<{ blocked: boolean; username: string }>(`/chat/user/block/${userId}`, {}),
  unblock: (userId: number) => del<{ blocked: boolean }>(`/chat/user/block/${userId}`),
  blocks: () => get<BlockItem[]>('/chat/user/blocks'),

  /** 通知中心 */
  notifications: (page = 1) =>
    get<NotificationItem[]>(`/chat/user/notifications?page=${page}&per_page=20`),
  unreadCount: () => get<{ unread: number }>('/chat/user/notifications/unread'),
  markRead: (id?: number) => post<{ ok: boolean }>('/chat/user/notifications/read', { id: id ?? 0 }),

  /** MBTI */
  mbtiQuestions: () => get<{ total: number; questions: MbtiQuestion[] }>('/chat/mbti/questions'),
  mbtiSubmit: (answers: Record<number, number>) =>
    post<{ type: string; description: string; scores: Record<string, number> }>('/chat/mbti/submit', { answers }),
  mbtiResult: () => get<{ type: string; description: string }>('/chat/mbti/result'),

  /** 账号注销（不可逆） */
  deactivate: (password: string) => post<{ deactivated: boolean }>('/chat/auth/deactivate', { password }),
};

// ============================================================
// 综合反馈 API（举报用户 / bug / 功能建议）
// ============================================================

/** 反馈类型 */
export type FeedbackType = 'user_report' | 'bug' | 'feature';

/** 聊天上下文条目（被举报消息前后各 5 条，前端截断 content 到 100 字） */
export interface FeedbackEvidenceItem {
  id: number;
  username: string;
  content: string;
  create_time_fmt: string;
  is_self: boolean;
}

/** 提交反馈入参 */
export interface FeedbackSubmitPayload {
  type: FeedbackType;
  /** user_report 时必填 */
  target_user_id?: number;
  /** 被举报消息所在的会话类型 */
  context_type?: '' | 'room' | 'private' | 'group';
  /** 对应 room_id / conv_id / group_id */
  context_id?: number;
  /** 举报原因 / 建议标题（≤255） */
  reason?: string;
  /** 详细描述（≤2000） */
  detail?: string;
  /** 聊天上下文 JSON 数组字符串（前后各 5 条） */
  evidence?: string;
}

/** 反馈记录（后端返回） */
export interface FeedbackRecord {
  id: number;
  type: FeedbackType;
  reporter_id: number;
  target_user_id: number;
  target_username: string;
  context_type: string;
  context_id: number;
  reason: string;
  detail: string;
  evidence: FeedbackEvidenceItem[];
  status: number;
  handle_note: string;
  create_time: number;
}

export const feedbackApi = {
  /** 提交综合反馈（需登录） */
  submit: (data: FeedbackSubmitPayload) =>
    post<{ id: number }>('/chat/feedback', data),

  /** 查询自己提交的反馈记录（需登录，按 id desc 最多 50 条） */
  list: () =>
    get<FeedbackRecord[]>('/chat/feedback'),
};

// ============================================================
// 安装中心 API（公开接口，无需 token；直接 fetch，不走统一 request()）
// 后端：thinkPHP app/system/controller/Installer.php
//   GET  /install          环境检测（已安装 → HTTP 423）
//   POST /install/test-db  数据库连接测试（连接失败仍 HTTP 200 + ok:false）
//   POST /install/run      执行安装（同步长请求 30-90s，刻意不设短超时）
// 错误语义统一：HTTP 状态码与 body.code 保持一致（400/423/500 均为真 HTTP 码），
// 前端两种都判（res.status 与 parsed.code 双保险）。
// ============================================================

/** 安装接口网络/CORS 失败（fetch 抛 TypeError）：后端不可达或 CORS_ALLOW_ORIGIN 未放行当前 origin */
export class InstallNetworkError extends Error {
  constructor() {
    super('无法连接后端（网络错误或 CORS 未放行）');
    this.name = 'InstallNetworkError';
  }
}

/** 系统已安装（HTTP 423）：hint 为后端只读提示文案 */
export class InstallLockedError extends Error {
  hint: string;
  constructor(hint: string) {
    super('系统已安装');
    this.name = 'InstallLockedError';
    this.hint = hint;
  }
}

export interface InstallCheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

export interface InstallCheckData {
  installed: boolean;
  can_reinstall: boolean;
  hint?: string;
  /** 后端实际返回对象 {key: {label,ok,detail}}；数组为兼容形态，页面层统一 normalize */
  checks?: InstallCheckItem[] | Record<string, InstallCheckItem>;
  /** 当前 .env 数据库配置（刻意不含密码） */
  db?: { host: string; port: number; name: string; user: string; charset: string; writable_env: boolean };
}

export interface InstallDbPayload {
  host: string;
  port: number;
  name: string;
  user: string;
  pass: string;
  charset?: string;
}

export interface InstallTestDbData {
  ok: boolean;
  version?: string;
  database_exists?: boolean;
  can_create_db?: boolean;
  message?: string;
  error?: string;
  hint?: string;
}

export interface InstallRunPayload extends InstallDbPayload {
  admin_username: string;
  admin_password: string;
}

export interface InstallRunData {
  ok: boolean;
  message?: string;
  /** 明文管理员密码（后端在 data.admin.password 回显一次，admin_password 为兼容字段） */
  admin_password?: string;
  admin?: { username?: string; password?: string; note?: string };
  completed_steps?: string[];
  error?: string;
  hint?: string;
}

/** 安装接口专用 fetch：区分 423（已安装）与网络/CORS 失败；run 为同步长请求，不设超时 */
async function installRequest<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    });
  } catch {
    // 「后端不可达」与「CORS 未放行」在浏览器里都表现为 fetch TypeError("Failed to fetch")
    throw new InstallNetworkError();
  }

  let parsed: { code?: number; msg?: string; data?: T } | null = null;
  try {
    parsed = await res.json();
  } catch {
    parsed = null;
  }
  const code = parsed?.code ?? res.status;

  if (res.status === 423 || code === 423) {
    const d = (parsed?.data ?? {}) as { hint?: string; error?: string };
    throw new InstallLockedError(d.hint || d.error || '系统已安装');
  }

  if (!res.ok || code !== 200) {
    const d = (parsed?.data ?? {}) as { error?: string; hint?: string; completed_steps?: string[] };
    const err = new Error(d.error || parsed?.msg || `服务器错误（HTTP ${res.status}）`);
    (err as Error & { hint?: string; completed_steps?: string[] }).hint = d.hint;
    (err as Error & { hint?: string; completed_steps?: string[] }).completed_steps = d.completed_steps;
    throw err;
  }

  return parsed?.data as T;
}

export const installApi = {
  /** 环境检测（公开）；已安装时抛 InstallLockedError（携带 hint） */
  check: () => installRequest<InstallCheckData>('/install', 'GET'),

  /** 数据库连接测试（公开）；连接失败返回 {ok:false, error, hint}（HTTP 仍 200，由调用方读 ok） */
  testDb: (payload: InstallDbPayload) =>
    installRequest<InstallTestDbData>('/install/test-db', 'POST', payload),

  /** 执行安装（公开同步长请求，30-90s）；校验/连接/迁移失败抛带 hint 的 Error */
  run: (payload: InstallRunPayload) =>
    installRequest<InstallRunData>('/install/run', 'POST', payload),
};

// ============================================================
// 最近列表自定义排序 API（需登录；后端全量覆盖保存到 conv_sort 表）
// conv_key 行键约定：房间 `r:<room_id>` / 私聊 `p:<peer_uid>`（与前端合并键一致）
// ============================================================

/** 后端返回的已保存顺序行 */
export interface ConvSortItem {
  conv_key: string;
  sort_pos: number;
}

export const convSortApi = {
  /** 读取当前用户已保存的「最近」列表顺序（无则空数组） */
  convSortGet: () =>
    get<{ items: ConvSortItem[] }>('/chat/conv-sort'),

  /** 全量覆盖保存顺序（items = 当前展示顺序的 conv_key 序列；空数组=清空回默认顺序） */
  convSortPost: (items: string[]) =>
    post<null>('/chat/conv-sort', { items }),
};
