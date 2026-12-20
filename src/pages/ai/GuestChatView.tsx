// 游客轨聊天视图：本地存储（localStorage）会话，无 AI 调用。
// 发送消息 → 本地保存会话+用户消息 + 提示性 AI 占位回复；反馈按钮写本地。
// 布局对齐截图 4：中央 logo + 问候 + 模式条 + 底部输入框。
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { ModeBar } from './ModeBar';
import type { ModePreset } from './modes';
import { MODE_PRESETS, getCustomPrompt, setCustomPrompt } from './modes';
import type { LocalMsg } from './types';
import {
  addLocalChat,
  appendLocalMsg,
  estTokens,
  localChats,
  localMsgsOf,
  renameLocalChat,
  setLocalFeedback,
} from './localAi';

const GUEST_HINT = '[提示] 当前为游客模式，消息仅保存在本机（TXT 本地存储），不会调用 AI。注册/登录后可获得完整 AI 回复。';

export function GuestChatView({ chatId, onChatCreated }: {
  /** '0' = 草稿（欢迎态）；'l...' = 本地会话 id */
  chatId: string;
  onChatCreated: (id: string) => void;
}) {
  const isDraft = chatId === '0';
  const [input, setInput] = useState('');
  const [preset, setPreset] = useState<ModePreset>(MODE_PRESETS[1]);
  const [messages, setMessages] = useState<LocalMsg[]>([]);
  const [chatTitle, setChatTitle] = useState('');
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setInput('');
    setSending(false);
    if (isDraft) { setMessages([]); setChatTitle(''); return; }
    const c = localChats().find((x) => x.id === chatId);
    setMessages(c ? localMsgsOf(chatId) : []);
    setChatTitle(c?.title || '新对话');
  }, [chatId, isDraft]);

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  const refresh = useCallback(() => {
    if (!isDraft) {
      setMessages(localMsgsOf(chatId));
      setChatTitle(localChats().find((x) => x.id === chatId)?.title || '新对话');
    }
  }, [chatId, isDraft]);

  const doSend = () => {
    const text = input.trim();
    if (!text || sending) return;
    const cp = getCustomPrompt();
    const content = cp ? `${cp}\n\n${text}` : text;
    setCustomPrompt('');
    let id = chatId;
    if (isDraft) {
      const c = addLocalChat(preset.mode, preset.deepThinking);
      renameLocalChat(c.id, content.slice(0, 20));
      id = c.id;
      onChatCreated(id);
    }
    setSending(true);
    appendLocalMsg(id, 'user', content, estTokens(content), 0);
    appendLocalMsg(id, 'assistant', GUEST_HINT, 0, estTokens(GUEST_HINT));
    setInput('');
    if (!isDraft) refresh();
    setSending(false);
  };

  const onFeedback = (index: number, value: 0 | 1 | 2) => {
    if (isDraft) return;
    setLocalFeedback(chatId, index, value);
    refresh();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
  };

  const aiIndex = (i: number) => messages.slice(0, i).filter((m) => m.role === 'assistant').length;

  return (
    <div className="flex flex-col h-full min-h-0">
      {isDraft ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 min-h-0">
          <img src="/logo.png" alt="Arcle" className="w-14 h-14" style={{ borderRadius: '3px', border: '1px solid var(--color-divider)' }} />
          <div className="text-lg font-semibold" style={{ color: 'var(--color-text)' }}>您好呀～我是弧光 AI 助手</div>
          <div className="text-sm" style={{ color: 'var(--color-text-light)' }}>请问有什么可以帮您?</div>
          <div className="relative flex-1" style={{ minHeight: 0, width: '100%' }} />
        </div>
      ) : (
        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-4 min-h-0">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.map((m, i) =>
              m.role === 'user' ? (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] px-3 py-2.5 text-sm whitespace-pre-wrap"
                    style={{ background: 'var(--color-primary)', color: '#fff', borderRadius: '3px' }}>
                    {m.content}
                  </div>
                </div>
              ) : (
                <div key={i} className="flex flex-col items-start gap-1.5 max-w-full">
                  <div className="w-full px-3 py-2.5 text-sm"
                    style={{ background: 'var(--color-card)', border: '1px solid var(--color-divider)', borderRadius: '3px' }}>
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </div>
                  <div className="flex items-center gap-1">
                    <button className="p-1 transition-colors hover:bg-[var(--color-hover-bg)]"
                      style={{ color: m.feedback === 1 ? 'var(--color-success)' : 'var(--color-text-muted)' }}
                      title="有帮助" onClick={() => onFeedback(i, m.feedback === 1 ? 0 : 1)}>
                      <ThumbsUp size={14} />
                    </button>
                    <button className="p-1 transition-colors hover:bg-[var(--color-hover-bg)]"
                      style={{ color: m.feedback === 2 ? 'var(--color-error)' : 'var(--color-text-muted)' }}
                      title="没帮助" onClick={() => onFeedback(i, m.feedback === 2 ? 0 : 2)}>
                      <ThumbsDown size={14} />
                    </button>
                  </div>
                </div>
              ),
            )}
            {sending && (
              <div className="px-3 py-2 text-sm" style={{ color: 'var(--color-text-muted)', background: 'var(--color-card-alt)' }}>正在保存到本机...</div>
            )}
          </div>
        </div>
      )}

      <div className="px-4 pb-3 pt-2 space-y-2">
        <div className="flex justify-center">
          <ModeBar activeKey={preset.key} onSelect={setPreset} onQuickPrompt={(p) => setInput((v) => (v ? v : p))} />
        </div>
        <div className="relative flex items-end gap-2 p-2.5"
          style={{ background: 'var(--color-card)', border: '1px solid var(--color-border)', borderRadius: '3px' }}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={Math.min(6, Math.max(1, input.split('\n').length))}
            placeholder="请输入问题..."
            className="flex-1 resize-none bg-transparent text-sm outline-none min-h-[44px]"
            style={{ color: 'var(--color-text)', lineHeight: 1.5 }}
          />
          <button
            onClick={doSend}
            disabled={!input.trim() || sending}
            className="shrink-0 flex items-center justify-center w-9 h-9 transition-colors"
            style={{
              background: input.trim() ? 'var(--color-primary)' : 'var(--color-card-alt)',
              color: input.trim() ? '#fff' : 'var(--color-text-muted)',
              borderRadius: '50%',
            }}
            title="发送"
          >
            <span className="text-base leading-none">➤</span>
          </button>
        </div>
        <div className="px-1 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
          Enter 发送 · Shift + Enter 换行
        </div>
      </div>
    </div>
  );
}
