// 模式切换条（截图 4 底部）：⚡快迭 / 🏔专业 / 🧠深度思考 / ✨优化 + ▾
// ▾ 下拉 = 快捷提示项（QUICK_PROMPTS）+「自定义提示词」输入项（localStorage 持久，随下条消息前缀）。
import { useState } from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { MODE_PRESETS, QUICK_PROMPTS, getCustomPrompt, setCustomPrompt } from './modes';
import type { ModePreset } from './modes';

export function ModeBar({ activeKey, onSelect, onQuickPrompt }: {
  activeKey: string;
  onSelect: (p: ModePreset) => void;
  onQuickPrompt: (prompt: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(getCustomPrompt());

  const applyCustom = (v: string) => {
    setCustomPrompt(v.trim());
    setCustom(v);
    if (v.trim()) onQuickPrompt(v.trim());
  };

  return (
    <div className="inline-flex items-center gap-0.5 p-1"
      style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border-light)', borderRadius: '9999px' }}>
      {MODE_PRESETS.map((p) => {
        const Icon = p.icon;
        const active = activeKey === p.key;
        return (
          <button
            key={p.key}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium transition-colors"
            style={{
              background: active ? 'var(--color-primary)' : 'transparent',
              color: active ? '#fff' : 'var(--color-text-secondary)',
              borderRadius: '9999px',
            }}
            onClick={() => onSelect(p)}
            title={`${p.label}模式`}
          >
            <Icon size={12} />
            <span>{p.label}</span>
          </button>
        );
      })}
      <button
        className="p-1.5"
        style={{ color: 'var(--color-text-muted)' }}
        onClick={() => setOpen((v) => !v)}
        title="快捷提示 / 自定义提示词"
      >
        <ChevronDown size={14} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div
          className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 w-60 py-1 z-20 shadow-lg"
          style={{ background: 'var(--color-card)', border: '1px solid var(--color-divider)', borderRadius: '3px' }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3 pt-1.5 pb-1 text-xs" style={{ color: 'var(--color-text-muted)' }}>快捷提示</div>
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp.label}
              className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--color-hover-bg)] transition-colors"
              style={{ color: 'var(--color-text)' }}
              onClick={() => { onQuickPrompt(qp.prompt); setOpen(false); }}
            >
              {qp.label}
            </button>
          ))}
          <div className="px-3 pt-1.5 pb-1 text-xs border-t my-1" style={{ color: 'var(--color-text-muted)', borderColor: 'var(--color-divider)' }}>
            自定义提示词{custom && <span>（已设置，随下一条消息发送）</span>}
          </div>
          <div className="px-3 pb-2 flex gap-1.5">
            <input
              value={custom}
              onChange={(e) => applyCustom(e.target.value)}
              placeholder="输入指令，如：回答尽量简短"
              className="flex-1 px-2 py-1.5 text-xs min-w-0"
              style={{ background: 'var(--color-card-alt)', border: '1px solid var(--color-border)', color: 'var(--color-text)', borderRadius: '3px' }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
