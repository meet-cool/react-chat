/**
 * 哈希头像（Identicon）
 *
 * 使用 FNV-1a 哈希算法对种子字符串（如 "group:3:技术交流" / "room:1:公共大厅"）
 * 生成确定性结果，再映射为 5×5 对称色块图案与配色：
 * 同一个群聊/聊天室永远得到同一张头像，不同群聊/聊天室头像互不相同。
 */
import { useState } from 'react';
import { normalizeImageUrl } from '../lib/imageUrl';


interface HashAvatarProps {
  seed: string;
  size?: number;
  className?: string;
  title?: string;
}

/** FNV-1a 32 位哈希 */
function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** 线性同余伪随机序列（由种子驱动，保证确定性） */
function makeRng(seedNum: number) {
  let s = seedNum || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

export function hashAvatarColors(seed: string): { fg: string; fg2: string; bg: string } {
  const h1 = fnv1a(seed) % 360;
  const h2 = fnv1a(seed + '#c2') % 360;
  return {
    fg: `hsl(${h1}, 62%, 48%)`,
    fg2: `hsl(${h2}, 55%, 62%)`,
    bg: `hsl(${h1}, 45%, 90%)`,
  };
}

export function HashAvatar({ seed, size = 40, className, title }: HashAvatarProps) {
  const seedNum = fnv1a(seed);
  const rng = makeRng(seedNum);
  const { fg, fg2, bg } = hashAvatarColors(seed);

  // 5×3 半边网格（左右镜像成 5×5 对称图案）
  const cells: Array<{ x: number; y: number; c: string }> = [];
  for (let x = 0; x < 3; x++) {
    for (let y = 0; y < 5; y++) {
      const v = rng();
      if (v > 0.52) {
        const color = v > 0.78 ? fg2 : fg;
        cells.push({ x, y, c: color });
        if (x < 2) cells.push({ x: 4 - x, y, c: color }); // 镜像
      }
    }
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 5 5"
      className={className}
      role="img"
      aria-label={title || seed}
      style={{ display: 'block', flexShrink: 0, borderRadius: 3 }}
      shapeRendering="crispEdges"
    >
      {title ? <title>{title}</title> : null}
      <rect width="5" height="5" fill={bg} />
      {cells.map((cell, i) => (
        <rect key={i} x={cell.x} y={cell.y} width="1" height="1" fill={cell.c} />
      ))}
    </svg>
  );
}

/**
 * 头像视图：优先渲染真实头像 URL（avatar 字段，如 QQ 头像链接）；
 * avatar 为空或图片加载失败时，兜底为哈希占位头像（HashAvatar）。
 * 与后端约定对应（GroupController.php L82）："avatar 为空时前端用 avatar_seed 做哈希生成占位头像"。
 * failedUrl 记录加载失败的具体 URL，切换到其他头像时自动重试，不会卡在失败态。
 */
export function AvatarView({ avatar, seed, size = 40, className, title }: {
  avatar?: string;
  seed: string;
  size?: number;
  className?: string;
  title?: string;
}) {
  const [failedUrl, setFailedUrl] = useState('');
  // 归一化：Pan 外链（绝对 URL，可能带 ?pwd）原样；本地相对路径（旧数据）拼 API 基址；
  // 空值或加载失败时兜底为哈希占位头像。failedUrl 记录的是归一化后的 URL。
  const src = normalizeImageUrl(avatar);
  if (!src || failedUrl === src) {
    return <HashAvatar seed={seed} size={size} className={className} title={title} />;
  }
  return (
    <img
      src={src}
      width={size}
      height={size}
      alt={title || ''}
      loading="lazy"
      className={className}
      style={{ display: 'block', flexShrink: 0, borderRadius: 3, objectFit: 'cover' }}
      onError={() => setFailedUrl(src)}
    />
  );
}
