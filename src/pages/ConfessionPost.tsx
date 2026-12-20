import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Heart, SendHorizonal, ArrowLeft, UserPlus, Check } from 'lucide-react';
import { confessionApi } from '../lib/api';
import { useApp } from '../lib/AppContext';
import type { Confession } from '../types';
import { ThemeKey, THEMES } from '../lib/themes';
import { CONFESSION_THEMES, SOLID_BG_COLORS } from '../lib/confessionThemes';
import type { ConfessionTheme } from '../lib/confessionThemes';

export function ConfessionPost() {
  const navigate = useNavigate();
  const { addToast } = useApp();
  const [content, setContent] = useState('');
  const [target, setTarget] = useState('');
  const [anonymous, setAnonymous] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [isLogged, setIsLogged] = useState(false);
  const [theme, setTheme] = useState<ThemeKey>(() => {
    const saved = localStorage.getItem('confession_theme');
    return (saved === 'ocean' || saved === 'pink' || saved === 'default') ? saved : 'pink';
  });
  const [selectedTheme, setSelectedTheme] = useState<ConfessionTheme>(() => {
    const saved = localStorage.getItem('confession_detail_theme');
    return Object.keys(CONFESSION_THEMES).includes(saved ?? '') ? (saved as ConfessionTheme) : 'pink';
  });
  const [selectedBgColor, setSelectedBgColor] = useState('#FFFFFF');
  const [bgImage, setBgImage] = useState('');
  const T = THEMES[theme];

  useEffect(() => { localStorage.setItem('confession_theme', theme); }, [theme]);
  useEffect(() => { localStorage.setItem('confession_detail_theme', selectedTheme); }, [selectedTheme]);
  useEffect(() => {
    const updateBg = () => {
      const w = window.innerWidth;
      const isOcean = theme === 'ocean';
      setBgImage(w < 768 ? (isOcean ? 'mbbqbg-dark.svg' : 'mbbqbg.svg') : (isOcean ? 'bbqbg-dark.svg' : 'bbqbg.svg'));
    };
    updateBg();
    window.addEventListener('resize', updateBg);
    return () => window.removeEventListener('resize', updateBg);
  }, [theme]);
  useEffect(() => { setIsLogged(!!localStorage.getItem('arcle_token')); }, []);

  const handleSubmit = async () => {
    if (!content.trim() || content.trim().length < 2) { addToast('内容至少 2 个字', 'warning'); return; }
    setSubmitting(true);
    try {
      const res = await confessionApi.create({
        content, target_name: target, anonymous,
        theme: selectedTheme, bg_type: 'solid', bg_color: selectedBgColor,
      });
      if (isLogged) {
        addToast('表白成功！', 'success');
        const list = await confessionApi.list(1);
        const latest = list.items.find((c) => c.id === res.id);
        navigate(latest ? `/confessions/${latest.slug}` : '/confessions');
      } else {
        addToast('表白已提交，审核通过后将展示', 'info');
        navigate('/confessions');
      }
    } catch (err) {
      addToast(err instanceof Error ? err.message : '提交失败', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const previewTheme = CONFESSION_THEMES[selectedTheme];

  return (
    <div className="flex flex-col h-screen" style={{ background: T.cardBg, backgroundImage: bgImage ? `url(/${bgImage})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
      {/* 头部 */}
      <div className="px-4 py-3 border-b flex items-center gap-3 flex-wrap" style={{ background: T.cardBg, borderColor: T.cardBorder }}>
        <button onClick={() => navigate('/confessions')} className="btn btn-sm btn-ghost" style={{ minWidth: 36 }}>
          <ArrowLeft size={14} />
        </button>
        <h1 className="text-base font-bold flex-1 min-w-0 truncate" style={{ color: T.text }}>写表白</h1>
        {!isLogged && <span className="text-xs px-2 py-0.5" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)' }}>未登录·审核制</span>}
        <div className="ml-auto">
          <select value={theme} onChange={(e) => setTheme(e.target.value as ThemeKey)} className="text-sm" style={{ background: 'transparent', border: 'none', color: T.text, borderRadius: '3px', padding: '4px 6px', outline: 'none', cursor: 'pointer' }}>
            <option value="ocean">海洋</option><option value="pink">粉色</option><option value="default">默认</option>
          </select>
        </div>
      </div>

      {!isLogged && (
        <div className="px-4 py-2 text-xs" style={{ background: 'var(--color-warning-bg)', color: 'var(--color-warning)' }}>
          未登录用户每日限 10 条，提交后需审核通过才展示。
          <button onClick={() => navigate('/login')} className="ml-2 underline font-medium">登录享更多权益</button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4">
        {/* 内容 */}
        <div>
          <label className="text-sm font-medium mb-1 block" style={{ color: T.text }}>表白内容 <span style={{ color: 'var(--color-error)' }}>*</span></label>
          <textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="写下你想说的话..." rows={6} maxLength={500} className="text-sm resize-none" style={{ background: T.inputBg, border: `1px solid ${T.cardBorder}`, color: T.text, borderRadius: '3px', padding: '10px 12px', outline: 'none', width: '100%', minHeight: 120 }} />
          <p className="text-xs mt-1" style={{ color: T.textMuted }}>{content.length}/500</p>
        </div>

        {/* 对象昵称 */}
        <div>
          <label className="text-sm font-medium mb-1 block" style={{ color: T.text }}>对象昵称（选填）</label>
          <input type="text" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="你想对谁表白？" maxLength={50} className="text-sm w-full" style={{ background: T.inputBg, border: `1px solid ${T.cardBorder}`, color: T.text, borderRadius: '3px', padding: '8px 12px', outline: 'none' }} />
        </div>

        {/* 显示方式 */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={{ color: T.text }}>显示方式</label>
          <div className="flex gap-3">
            <button onClick={() => setAnonymous(true)} className="flex-1 py-2 text-sm transition-all" style={anonymous ? { background: T.labelBg, color: T.primary, border: `2px solid ${T.primary}`, borderRadius: '3px' } : { background: T.cardBg, color: T.textMuted, border: `2px solid ${T.cardBorder}`, borderRadius: '3px' }}>
              <Heart size={14} className="inline mr-1" />匿名表白
            </button>
            <button onClick={() => setAnonymous(false)} className="flex-1 py-2 text-sm transition-all" style={!anonymous ? { background: T.labelBg, color: T.primary, border: `2px solid ${T.primary}`, borderRadius: '3px' } : { background: T.cardBg, color: T.textMuted, border: `2px solid ${T.cardBorder}`, borderRadius: '3px' }}>
              <UserPlus size={14} className="inline mr-1" />实名表白
            </button>
          </div>
        </div>

        {/* 表白主题 - 5套预设 */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={{ color: T.text }}>详情页主题</label>
          <div className="grid grid-cols-5 gap-2">
            {(Object.keys(CONFESSION_THEMES) as ConfessionTheme[]).map((key) => {
              const opt = CONFESSION_THEMES[key];
              const isSel = selectedTheme === key;
              return (
                <button key={key} onClick={() => setSelectedTheme(key)} className="flex flex-col items-center gap-1.5 p-2 transition-all"
                  style={{
                    background: isSel ? opt.accentLight : 'var(--color-card-alt)',
                    border: isSel ? `2px solid ${opt.accent}` : '1px solid var(--color-border)',
                    borderRadius: '3px', cursor: 'pointer',
                  }}>
                  {/* 色块：用主题代表色（swatch），白系主题用浅灰、深色主题用主题主色，保证白底页面上可辨识 */}
                  <div className="w-8 h-8 rounded-sm relative" style={{ background: opt.swatch, border: '1px solid var(--color-border)' }}>
                    {isSel && <Check size={14} className="absolute inset-0 m-auto" style={{ color: opt.accent }} />}
                  </div>
                  <span className="text-[10px]" style={{ color: isSel ? opt.accent : 'var(--color-text-muted)' }}>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* 墙上卡片背景色 */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={{ color: T.text }}>墙上卡片背景</label>
          <div className="flex flex-wrap gap-2">
            {SOLID_BG_COLORS.map((c) => {
              const isSel = selectedBgColor === c;
              return (
                <button key={c} onClick={() => setSelectedBgColor(c)} className="w-8 h-8 relative flex items-center justify-center transition-transform hover:scale-110"
                  style={{ background: c, border: isSel ? `2px solid ${previewTheme.accent}` : '1px solid var(--color-border)', borderRadius: '3px', cursor: 'pointer' }}>
                  {isSel && <Check size={14} style={{ color: 'rgba(0,0,0,0.55)' }} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* 预览 */}
        <div>
          <label className="text-sm font-medium mb-2 block" style={{ color: T.text }}>预览</label>
          <div className="p-3 rounded-sm" style={{ background: previewTheme.detailGradient, backgroundColor: previewTheme.detailBg, border: `1px solid ${previewTheme.cardBorder}`, minHeight: 80 }}>
            <div className="p-3" style={{ background: previewTheme.cardBg, border: `1px solid ${previewTheme.cardBorder}`, borderRadius: '3px', boxShadow: previewTheme.cardShadow }}>
              <div className="flex items-center gap-2 mb-2">
                <div className="flex items-center justify-center font-bold text-xs" style={{ width: 24, height: 24, background: previewTheme.accentLight, color: previewTheme.accent, borderRadius: '3px' }}>
                  匿
                </div>
                <div>
                  <p className="text-xs font-medium" style={{ color: previewTheme.text }}>{target || '匿名'}</p>
                  <p className="text-xs" style={{ color: previewTheme.muted }}>详情页效果预览</p>
                </div>
              </div>
              <p className="text-sm leading-relaxed" style={{ color: previewTheme.textSecondary }}>
                {content || '你的表白内容将显示在这里…'}
              </p>
              <div className="mt-2 flex items-center gap-2">
                <button type="button" className="flex items-center gap-1.5" style={{ height: 28, padding: '0 12px', fontSize: 12, border: `1px solid ${previewTheme.accent}`, background: 'transparent', color: previewTheme.accent, borderRadius: 3, cursor: 'default' }}>
                  <Heart size={12} />喜欢 0
                </button>
                <span className="text-xs" style={{ color: previewTheme.muted }}>卡片背景将使用上方所选颜色</span>
              </div>
            </div>
          </div>
        </div>

        {/* 提交 */}
        <button onClick={handleSubmit} disabled={submitting || !content.trim() || content.trim().length < 2} style={{ minHeight: 44, background: T.primary, color: '#fff', borderColor: T.primary }} className="w-full">
          <SendHorizonal size={16} />{submitting ? '提交中...' : '发送表白'}
        </button>
      </div>
    </div>
  );
}
