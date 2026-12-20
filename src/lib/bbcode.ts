/*
 * BBCode 解析器：将论坛风格 BBCode 标签转为安全的 HTML。
 * 流程：先整体 HTML 转义（防注入），再按标签替换；
 * [code] 内不做任何标签解析（原始文本展示）。
 */
import { normalizeImageUrl } from './imageUrl';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 校验颜色值：只放行 #hex / 英文颜色名 / rgb(a) 形式，防止样式注入 */
function safeColor(v: string): string | null {
  const t = v.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(t)) return t;
  if (/^[a-zA-Z]{3,20}$/.test(t)) return t;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/.test(t)) return t;
  return null;
}

/** 校验尺寸值：数字(8-100) 转像素 */
function safeSize(v: string): string | null {
  const t = v.trim();
  if (/^\d{1,3}$/.test(t)) return Math.min(100, Math.max(8, parseInt(t, 10))) + 'px';
  return null;
}

/** 安全链接：仅允许 http(s) 外链或站内绝对路径，拒绝 //（协议相对）与 /\ 等可被解析为外域的形式 */
function safeUrl(v: string): string | null {
  const t = v.trim();
  if (t.startsWith('//')) return null;
  if (/^https?:\/\/[^\s"'<>]+$/i.test(t)) return t;
  if (/^\/[^\s"'<>]+$/.test(t)) return t;   // 仅站内绝对路径（不含 //）
  return null;
}

export function renderBBCode(input: string): string {
  if (!input) return '';
  let html = escapeHtml(input);

  // [code]...[/code] 先抽出占位，避免内部被其它规则替换
  const codeBlocks: string[] = [];
  html = html.replace(/\[code\]([\s\S]*?)\[\/code\]/gi, (_match, inner: string) => {
    codeBlocks.push(
      '<pre class="bbcode-code">' + inner.replace(/^\n+|\n+$/g, '') + '</pre>'
    );
    return '\u0000CODE' + (codeBlocks.length - 1) + '\u0000';
  });

  const rules: Array<[RegExp, (...args: string[]) => string]> = [
    // [b][i][u][s]
    [/\[b\]([\s\S]*?)\[\/b\]/gi, (_m, p1) => '<strong>' + p1 + '</strong>'],
    [/\[i\]([\s\S]*?)\[\/i\]/gi, (_m, p1) => '<em>' + p1 + '</em>'],
    [/\[u\]([\s\S]*?)\[\/u\]/gi, (_m, p1) => '<u>' + p1 + '</u>'],
    [/\[s\]([\s\S]*?)\[\/s\]/gi, (_m, p1) => '<s>' + p1 + '</s>'],
    // [color=xxx]
    [/\[color=([^\]]+)\]([\s\S]*?)\[\/color\]/gi, (_m, p1, p2) => {
      const c = safeColor(p1);
      return c ? '<span style="color:' + c + '">' + p2 + '</span>' : p2;
    }],
    // [size=n]
    [/\[size=([^\]]+)\]([\s\S]*?)\[\/size\]/gi, (_m, p1, p2) => {
      const s = safeSize(p1);
      return s ? '<span style="font-size:' + s + '">' + p2 + '</span>' : p2;
    }],
    // [url=...]text[/url] 与 [url]...[/url]
    [/\[url=([^\]]+)\]([\s\S]*?)\[\/url\]/gi, (_m, p1, p2) => {
      const u = safeUrl(p1);
      return u ? '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + p2 + '</a>' : p2;
    }],
    [/\[url\]([\s\S]*?)\[\/url\]/gi, (_m, p1) => {
      const u = safeUrl(p1);
      return u ? '<a href="' + u + '" target="_blank" rel="noopener noreferrer">' + u + '</a>' : p1;
    }],
    // [img]url[/img]
    [/\[img\]([\s\S]*?)\[\/img\]/gi, (_m, p1) => {
      const u = safeUrl(p1);
      // 归一化：Pan 外链（绝对 URL，可能带 ?pwd）原样；站内相对路径（旧数据 /uploads/...）拼 API 基址
      const src = u ? normalizeImageUrl(u) : null;
      // onerror 兜底：图床 404/防盗链/断网时把 <img> 替换成「图片加载失败」占位，
      // 避免显示浏览器默认破损图片图标
      return src
        ? '<img src="' + src + '" alt="图片" class="bbcode-img" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\';var s=this.parentElement;if(s){s.insertAdjacentHTML(\'beforeend\',\'<span class=\\\'bbcode-img-fail\\\' style=\\\'display:inline-block;padding:2px 8px;font-size:12px;color:var(--color-text-muted);background:var(--color-card-alt);border:1px solid var(--color-divider);border-radius:3px>图片加载失败</span>\');}" />'
        : p1;
    }],
    // [quote] 与 [quote=作者]
    [/\[quote=([^\]]*)\]([\s\S]*?)\[\/quote\]/gi, (_m, p1, p2) =>
      '<blockquote class="bbcode-quote"><span class="bbcode-quote-author">' + p1 + '：</span>' + p2 + '</blockquote>'],
    [/\[quote\]([\s\S]*?)\[\/quote\]/gi, (_m, p1) => '<blockquote class="bbcode-quote">' + p1 + '</blockquote>'],
    // [center]
    [/\[center\]([\s\S]*?)\[\/center\]/gi, (_m, p1) => '<div style="text-align:center">' + p1 + '</div>'],
    // [list][*]..[/list]
    [/\[list\]([\s\S]*?)\[\/list\]/gi, (_m, p1) => {
      const items = p1
        .split(/\[\*\]/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => '<li>' + s + '</li>')
        .join('');
      return items ? '<ul class="bbcode-list">' + items + '</ul>' : '';
    }],
  ];

  for (const [re, fn] of rules) {
    html = html.replace(re, fn as any);
  }

  // 未闭合的残留标签去掉方括号形式，避免裸露
  html = html.replace(/\[\/?(?:b|i|u|s|color|size|url|img|quote|center|list)\b[^\]]*\]/gi, '');

  // 还原 code 块
  html = html.replace(/\u0000CODE(\d+)\u0000/g, (_m, i: string) => codeBlocks[Number(i)] ?? '');

  // 裸链接转可点击（跳过已生成的属性值）
  html = html.replace(/(^|>|\s)(https?:\/\/[^\s<]+)/g, (m, pre: string, url: string) => {
    if (pre === '"' || pre === "'") return m;
    return pre + '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + url + '</a>';
  });

  // 换行
  html = html.replace(/\n/g, '<br/>');
  return html;
}

/**
 * 检测文本是否包含「成对的」BBCode 标签（开标签 + 闭标签）。
 *
 * 用途：发送时自动判定消息类型——即使用户停在「纯文本」模式，
 *      只要内容里真的写了 BBCode（如 [b]粗[/b]、[img]url[/img]），
 *      就以 type='bbcode' 发送，避免前端按纯文本渲染成字面量。
 *
 * 只认「成对闭合」的标签，孤立的 `[b]`（未闭合）不算，避免误判。
 */
const BBCODE_PAIRED_TAGS = 'b|i|u|s|center|quote|code|list|url|img|color|size';

const BBCODE_PAIR_RE = new RegExp(
  `\\[(?:${BBCODE_PAIRED_TAGS})(?:=[^\\]]*)?\\][\\s\\S]*?\\[\\/(?:${BBCODE_PAIRED_TAGS})\\]`,
  'i',
);

/** 文本是否含成对 BBCode 标签（用于发送时自动升级 type='bbcode'） */
export function hasBbcodeMarkup(input: string): boolean {
  if (!input) return false;
  return BBCODE_PAIR_RE.test(input);
}

/**
 * 决定消息最终 type：显式 bbcode 模式，或内容含成对 BBCode 标签时，都按 bbcode 发送。
 * 集中在此，房间/群聊/私聊三处输入共用同一判定，避免各处逻辑漂移。
 */
export function resolveMessageType(content: string, mode: 'text' | 'bbcode'): 'text' | 'bbcode' {
  return mode === 'bbcode' || hasBbcodeMarkup(content) ? 'bbcode' : 'text';
}
