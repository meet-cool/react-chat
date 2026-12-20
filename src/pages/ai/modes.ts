// 回答模式预设（4 模式 = 4 套调用预设；后端 AiService::streamChat 按 mode 应用温度/系统提示词覆盖）
// - fast（快迭）：temperature 0.3，低冗余直答
// - professional（专业）：默认温度，结构化标准回答
// - 深度思考：fast 底座 + deep_thinking=true（后端追加「分步推理」system 段）
// - optimize（优化）：temperature 0.4 + 「打磨/简洁/术语」system 段（代码与文案向）
import { Zap, Mountain, Brain, Sparkles } from 'lucide-react';

export type AiMode = 'fast' | 'professional' | 'optimize';

export interface ModePreset {
  key: 'fast' | 'professional' | 'deep' | 'optimize';
  label: string;
  icon: typeof Zap;
  /** 实际发给后端的 mode 值 */
  mode: AiMode;
  deepThinking: boolean;
}

export const MODE_PRESETS: ModePreset[] = [
  { key: 'fast', label: '快迭', icon: Zap, mode: 'fast', deepThinking: false },
  { key: 'professional', label: '专业', icon: Mountain, mode: 'professional', deepThinking: false },
  { key: 'deep', label: '深度思考', icon: Brain, mode: 'fast', deepThinking: true },
  { key: 'optimize', label: '优化', icon: Sparkles, mode: 'optimize', deepThinking: false },
];

/** 从会话数据还原当前选中的预设 key */
export function presetOf(mode: string, deepThinking: boolean): string {
  if (deepThinking) return 'deep';
  if (mode === 'professional') return 'professional';
  if (mode === 'optimize') return 'optimize';
  return 'fast';
}

export interface QuickPrompt {
  label: string;
  prompt: string;
}

/** 下拉菜单「优化/自定义」快捷项（与原 AiChatView QUICK_PROMPTS 一致） */
export const QUICK_PROMPTS: QuickPrompt[] = [
  { label: '精炼表达', prompt: '请用更精炼、直接的方式回答，只保留结论、关键依据和必要步骤。' },
  { label: '详细说明', prompt: '请补充背景、步骤、示例、边界条件和验证方法。' },
  { label: '总结要点', prompt: '请总结当前内容的核心要点，并按重要性排序。' },
  { label: '给出步骤', prompt: '请将解决方案整理为清晰、可执行的步骤。' },
  { label: '补充示例', prompt: '请结合一个具体示例进一步说明。' },
  { label: '检查问题', prompt: '请检查前面的结论是否存在遗漏、风险或不准确之处。' },
];

/** 自定义提示词（下拉「自定义提示词」输入项；随下一条消息前缀发送，不入库） */
const CUSTOM_KEY = 'arcle_ai_custom_prompt';
export const getCustomPrompt = (): string => localStorage.getItem(CUSTOM_KEY) ?? '';
export const setCustomPrompt = (s: string): void => {
  if (s) localStorage.setItem(CUSTOM_KEY, s);
  else localStorage.removeItem(CUSTOM_KEY);
};
