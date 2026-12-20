import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Megaphone, Eye, ArrowLeft, Search, FileText, Loader2 } from 'lucide-react';
import { PaginationBar } from '../components/admin/PaginationBar';
import { useApp } from '../lib/AppContext';

/**
 * 官方文章/公告页（用户侧）
 *
 * 路由：/news（列表）与 /news/:id（详情深链），同组件 state 切换。
 * 数据全部来自后端：
 *  - GET /chat/articles?page=&per_page=&category=&keyword=（仅已发布）
 *  - GET /chat/articles/:id（全文 + views+1）
 * 正文为 markdown 风格纯文本，按 \n 换行渲染（whitespace-pre-wrap，不引 markdown 库）。
 */

interface ArticleItem {
  id: number;
  title: string;
  category: string;
  author: string;
  views: number;
  create_time: number;
  create_time_fmt: string;
  summary: string;
}

interface ArticleDetail extends ArticleItem {
  content: string;
}

interface Pagination {
  current_page: number;
  per_page: number;
  total: number;
  last_page: number;
}

const CATEGORIES = ['全部', '公告', '小程序编写', '使用技巧', '平台指南'] as const;
type Category = (typeof CATEGORIES)[number];

const PER_PAGE = 10;

export function NewsPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addToast } = useApp();

  // ===== 列表态 =====
  const [category, setCategory] = useState<Category>('全部');
  const [keyword, setKeyword] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [items, setItems] = useState<ArticleItem[]>([]);
  const [pagination, setPagination] = useState<Pagination>({ current_page: 1, per_page: PER_PAGE, total: 0, last_page: 1 });
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  // ===== 详情态 =====
  const [detail, setDetail] = useState<ArticleDetail | null>(null);
  const [detailNotFound, setDetailNotFound] = useState(false);

  const isDetail = id !== undefined;

  const fetchList = useCallback(async (p: number, cat: Category, kw: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), per_page: String(PER_PAGE) });
      if (cat !== '全部') params.set('category', cat);
      if (kw) params.set('keyword', kw);
      const res = await fetch(`/chat/articles?${params.toString()}`);
      const data = await res.json();
      if (data?.code === 200 && data.data) {
        setItems(data.data.items || []);
        setPagination(data.data.pagination || { current_page: p, per_page: PER_PAGE, total: 0, last_page: 1 });
      } else {
        addToast(data?.msg || '加载失败', 'error');
      }
    } catch {
      addToast('网络错误，加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  const fetchDetail = useCallback(async (articleId: string) => {
    setLoading(true);
    setDetailNotFound(false);
    try {
      const res = await fetch(`/chat/articles/${articleId}`);
      const data = await res.json();
      if (data?.code === 200 && data.data) {
        setDetail(data.data);
      } else {
        setDetail(null);
        setDetailNotFound(true);
      }
    } catch {
      addToast('网络错误，加载失败', 'error');
      setDetailNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    if (isDetail && id) fetchDetail(id);
    else fetchList(page, category, keyword);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetail, id, category, keyword]);

  // 切换分类 / 搜索时回第一页
  const applyFilter = (cat: Category, kw: string) => {
    setCategory(cat);
    setKeyword(kw);
    setPage(1);
    fetchList(1, cat, kw);
  };

  const handleSearch = () => applyFilter(category, searchInput.trim());

  if (isDetail) {
    return (
      <div className="min-h-screen" style={{ background: 'var(--color-bg-page)' }}>
        <div className="mx-auto max-w-3xl px-4 py-6">
          {/* 返回 */}
          <button
            onClick={() => navigate('/news')}
            className="flex items-center gap-1.5 text-sm mb-4 min-h-[44px]"
            style={{ color: 'var(--color-text-secondary)', background: 'transparent', border: 'none', cursor: 'pointer' }}
          >
            <ArrowLeft size={16} />
            返回列表
          </button>

          {loading ? (
            <div className="flex items-center justify-center py-16" style={{ color: 'var(--color-text-muted)' }}>
              <Loader2 size={20} className="animate-spin mr-2" />
              加载中…
            </div>
          ) : detailNotFound || !detail ? (
            <div
              className="border p-8 text-center"
              style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}
            >
              <FileText size={32} className="mx-auto mb-3" style={{ color: 'var(--color-text-muted)' }} />
              <p className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>文章不存在或已下线</p>
              <button
                className="btn btn-sm mt-4"
                onClick={() => navigate('/news')}
              >
                返回公告页
              </button>
            </div>
          ) : (
            <article className="border" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
              {/* 头部 */}
              <div className="px-5 py-5 border-b sm:px-8 sm:py-7" style={{ borderColor: 'var(--color-divider)' }}>
                <span
                  className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-sm mb-3"
                  style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
                >
                  {detail.category}
                </span>
                <h1 className="text-xl sm:text-2xl font-bold leading-snug" style={{ color: 'var(--color-text)' }}>
                  {detail.title}
                </h1>
                <div className="flex items-center gap-3 mt-3 text-xs flex-wrap" style={{ color: 'var(--color-text-muted)' }}>
                  <span>{detail.author}</span>
                  <span>{detail.create_time_fmt}</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye size={13} /> {detail.views} 次浏览
                  </span>
                </div>
              </div>
              {/* 正文：纯文本按 \n 换行 */}
              <div
                className="px-5 py-5 sm:px-8 sm:py-7 text-[15px] leading-relaxed whitespace-pre-wrap"
                style={{ color: 'var(--color-text-secondary)' }}
              >
                {detail.content}
              </div>
            </article>
          )}
        </div>
      </div>
    );
  }

  // ===== 列表态 =====
  return (
    <div className="min-h-screen" style={{ background: 'var(--color-bg-page)' }}>
      <div className="mx-auto max-w-3xl px-4 py-6">
        {/* 页头 */}
        <div className="flex items-center gap-2 mb-4">
          <Megaphone size={20} style={{ color: 'var(--color-primary)' }} />
          <h1 className="text-lg font-bold" style={{ color: 'var(--color-text)' }}>官方公告</h1>
        </div>

        {/* 分类 tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 mb-3" style={{ scrollbarWidth: 'thin' }}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => { setSearchInput(''); applyFilter(c, ''); }}
              className="text-sm px-3 py-1.5 min-h-[36px] transition-colors flex-shrink-0"
              style={
                category === c
                  ? { background: 'var(--color-primary)', color: '#FFFFFF', border: '1px solid var(--color-primary)' }
                  : { background: 'var(--color-card)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
              }
            >
              {c}
            </button>
          ))}
        </div>

        {/* 搜索框 */}
        <div className="flex gap-2 mb-4">
          <div className="flex-1 flex items-center border" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
            <Search size={15} className="ml-3 flex-shrink-0" style={{ color: 'var(--color-text-muted)' }} />
            <input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSearch(); }}
              placeholder="搜索文章标题…"
              className="w-full py-2.5 pl-2 text-sm"
              style={{ background: 'transparent', border: 'none', outline: 'none', color: 'var(--color-text)' }}
            />
          </div>
          <button className="btn btn-primary btn-sm min-w-[72px]" onClick={handleSearch}>搜索</button>
        </div>

        {/* 卡片列表 */}
        {loading ? (
          <div className="flex items-center justify-center py-16" style={{ color: 'var(--color-text-muted)' }}>
            <Loader2 size={20} className="animate-spin mr-2" />
            加载中…
          </div>
        ) : items.length === 0 ? (
          <div className="border p-10 text-center" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
            <Megaphone size={28} className="mx-auto mb-3" style={{ color: 'var(--color-text-muted)' }} />
            <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>暂无公告</p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map((a) => (
              <button
                key={a.id}
                onClick={() => navigate(`/news/${a.id}`)}
                className="w-full text-left border p-4 transition-[border-color] hover:border-[var(--color-primary)] block cursor-pointer"
                style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="inline-block text-[11px] font-medium px-2 py-0.5 rounded-sm"
                    style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}
                  >
                    {a.category}
                  </span>
                  <h2 className="text-[15px] font-semibold flex-1 min-w-0 truncate" style={{ color: 'var(--color-text)' }}>
                    {a.title}
                  </h2>
                </div>
                <p className="text-xs mt-2 leading-relaxed line-clamp-2" style={{ color: 'var(--color-text-light)' }}>
                  {a.summary}
                </p>
                <div className="flex items-center gap-3 mt-3 text-[11px] flex-wrap" style={{ color: 'var(--color-text-muted)' }}>
                  <span>{a.author}</span>
                  <span>{a.create_time_fmt}</span>
                  <span className="inline-flex items-center gap-1"><Eye size={12} />{a.views}</span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* 分页 */}
        {pagination.total > PER_PAGE && (
          <div className="mt-4 border" style={{ background: 'var(--color-card)', borderColor: 'var(--color-divider)' }}>
            <PaginationBar
              current={pagination.current_page}
              last={pagination.last_page}
              total={pagination.total}
              perPage={pagination.per_page}
              onChange={(p) => { setPage(p); fetchList(p, category, keyword); }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
