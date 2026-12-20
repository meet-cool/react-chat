import { useCallback, useEffect, useState } from 'react';
import {
  FileText, Plus, Loader2, Eye, Pencil, Trash2, RotateCcw, Save,
} from 'lucide-react';
import { useApp } from '../../lib/AppContext';
import { getAdminToken } from '../../lib/api';
import { PaginationBar } from '../../components/admin/PaginationBar';
import { ModalShell, ModalFooter } from './AdminUsersPage';

/**
 * 后台-文章管理（官方文章/公告 CRUD）
 *
 * 接口（admin 鉴权，Bearer 后台 token）：
 *  - GET  /chat/admin/articles?page=&status=&category=  列表（全量含草稿）
 *  - GET  /chat/admin/articles/:id                      详情（编辑回填全文）
 *  - POST /chat/admin/articles                           新建 {title,category,content,author,status}
 *  - POST /chat/admin/articles/:id                       更新（部分字段）
 *  - POST /chat/admin/articles/:id/delete                软删（status=0）
 * fetch 风格仿 AdminPluginsPage（页内直接 fetch，不动 lib/api.ts）。
 */

interface Article {
  id: number;
  title: string;
  category: string;
  summary: string;
  author: string;
  views: number;
  sort: number;
  status: number;
  create_time: number;
  create_time_fmt: string;
  status_label: string;
}

interface ArticleDetail extends Article {
  content: string;
}

interface ArticleForm {
  title: string;
  category: string;
  content: string;
  author: string;
  status: number;
}

const CATEGORY_OPTIONS = ['公告', '小程序编写', '使用技巧', '平台指南'];
const PER_PAGE = 20;

const inputCls = 'w-full text-sm border p-2.5';
const inputStyle = {
  background: 'var(--color-card)',
  borderColor: 'var(--color-border)',
  color: 'var(--color-text)',
} as const;
const labelCls = 'block text-xs font-medium mb-1.5';
const labelStyle = { color: 'var(--color-text-secondary)' } as const;

export function AdminArticlesPage() {
  const { addToast } = useApp();

  const [items, setItems] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'all' | '1' | '0'>('all');
  const [categoryFilter, setCategoryFilter] = useState('');

  // 表单弹窗（新建 / 编辑共用）
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ArticleForm>({ title: '', category: '公告', content: '', author: 'Arcle 官方', status: 1 });
  const [saving, setSaving] = useState(false);

  // 删除确认
  const [deleting, setDeleting] = useState<Article | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const fetchList = useCallback(async (p: number, status: string, category: string) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), per_page: String(PER_PAGE), status });
      if (category) params.set('category', category);
      const res = await fetch(`/chat/admin/articles?${params.toString()}`, {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.code === 200 && data.data) {
        setItems(data.data.items || []);
        setTotal(data.data.pagination?.total ?? 0);
      } else {
        addToast(data?.msg || '加载失败', 'error');
      }
    } catch {
      addToast('网络错误，加载失败', 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    fetchList(page, statusFilter, categoryFilter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, statusFilter, categoryFilter]);

  // ===== 新建 / 编辑 =====
  const openCreate = () => {
    setEditingId(null);
    setForm({ title: '', category: '公告', content: '', author: 'Arcle 官方', status: 1 });
    setFormOpen(true);
  };

  const openEdit = async (a: Article) => {
    try {
      const res = await fetch(`/chat/admin/articles/${a.id}`, {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.code === 200 && data.data) {
        const d: ArticleDetail = data.data;
        setEditingId(d.id);
        setForm({
          title: d.title,
          category: d.category || '公告',
          content: d.content || '',
          author: d.author || 'Arcle 官方',
          status: d.status,
        });
        setFormOpen(true);
      } else {
        addToast(data?.msg || '加载详情失败', 'error');
      }
    } catch {
      addToast('网络错误，加载详情失败', 'error');
    }
  };

  const submitForm = async () => {
    if (!form.title.trim()) { addToast('标题必填', 'error'); return; }
    if (!form.content.trim()) { addToast('正文不能为空', 'error'); return; }
    setSaving(true);
    try {
      const body = {
        title: form.title.trim(),
        category: form.category.trim() || '公告',
        content: form.content,
        author: form.author.trim() || 'Arcle 官方',
        status: form.status === 0 ? 0 : 1,
      };
      let res: Response;
      if (editingId == null) {
        res = await fetch('/chat/admin/articles', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAdminToken()}` },
          body: JSON.stringify(body),
        });
      } else {
        res = await fetch(`/chat/admin/articles/${editingId}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAdminToken()}` },
          body: JSON.stringify(body),
        });
      }
      const data = await res.json().catch(() => null);
      if (res.ok && data?.code === 200) {
        addToast(editingId == null ? '创建成功' : '更新成功', 'success');
        setFormOpen(false);
        fetchList(page, statusFilter, categoryFilter);
      } else {
        addToast(data?.msg || '保存失败', 'error');
      }
    } catch {
      addToast('网络错误，保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  // ===== 删除（软删） =====
  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      const res = await fetch(`/chat/admin/articles/${deleting.id}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAdminToken()}` },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.code === 200) {
        addToast('已删除', 'success');
        setDeleting(null);
        fetchList(page, statusFilter, categoryFilter);
      } else {
        addToast(data?.msg || '删除失败', 'error');
      }
    } catch {
      addToast('网络错误，删除失败', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const last = Math.max(1, Math.ceil(total / PER_PAGE));

  if (loading && items.length === 0) {
    return (
      <div className="p-6 text-center" style={{ color: 'var(--color-text-muted)' }}>
        <Loader2 size={18} className="inline animate-spin mr-2" /> 加载中…
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 flex-1 overflow-y-auto">
      {/* 页头 */}
      <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
        <h2 className="font-bold text-base flex items-center gap-2" style={{ color: 'var(--color-text)' }}>
          <FileText size={18} style={{ color: 'var(--color-primary)' }} /> 文章管理
        </h2>
        <button className="btn btn-primary btn-sm" onClick={openCreate}>
          <Plus size={14} /> 新建文章
        </button>
      </div>

      {/* 筛选 */}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        {([['all', '全部'], ['1', '已发布'], ['0', '草稿']] as const).map(([v, label]) => (
          <button
            key={v}
            onClick={() => { setStatusFilter(v); setPage(1); }}
            className="text-xs px-2.5 py-1.5 min-h-[32px] transition-colors"
            style={
              statusFilter === v
                ? { background: 'var(--color-primary)', color: '#FFFFFF', border: '1px solid var(--color-primary)' }
                : { background: 'var(--color-card)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
            }
          >
            {label}
          </button>
        ))}
        <select
          value={categoryFilter}
          onChange={(e) => { setCategoryFilter(e.target.value); setPage(1); }}
          className="text-xs border p-1.5 min-h-[32px]"
          style={inputStyle}
        >
          <option value="">全部分类</option>
          {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {/* 列表 */}
      {items.length === 0 ? (
        <div className="border p-10 text-center" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
          <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>暂无文章</p>
        </div>
      ) : (
        <div className="border overflow-hidden" style={{ background: 'var(--color-card)', borderColor: 'var(--color-border)' }}>
          {items.map((a) => (
            <div key={a.id} className="flex items-start gap-3 px-4 py-3 border-b last:border-b-0" style={{ borderColor: 'var(--color-divider)' }}>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold" style={{ color: 'var(--color-text)' }}>{a.title}</span>
                  <span className="inline-block text-[10px] px-1.5 py-px rounded-sm" style={{ background: 'var(--color-primary-light)', color: 'var(--color-primary)' }}>
                    {a.category}
                  </span>
                  <span className="inline-block text-[10px] px-1.5 py-px rounded-sm" style={
                    a.status === 1
                      ? { background: 'var(--color-success-light)', color: 'var(--color-success)' }
                      : { background: 'var(--color-warning-light)', color: 'var(--color-warning)' }
                  }>
                    {a.status === 1 ? '已发布' : '草稿'}
                  </span>
                </div>
                <p className="text-xs mt-1.5 line-clamp-1" style={{ color: 'var(--color-text-light)' }}>{a.summary}</p>
                <div className="flex items-center gap-3 mt-1.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                  <span>{a.author}</span>
                  <span>{a.create_time_fmt}</span>
                  <span className="inline-flex items-center gap-1"><Eye size={11} />{a.views}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button className="btn btn-sm p-1.5" title="编辑" onClick={() => openEdit(a)}>
                  <Pencil size={13} />
                </button>
                <button
                  className="btn btn-sm p-1.5"
                  title="删除"
                  style={{ color: 'var(--color-error)', borderColor: 'var(--color-error)' }}
                  onClick={() => setDeleting(a)}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 分页 */}
      {total > PER_PAGE && (
        <div className="mt-3">
          <PaginationBar
            current={page}
            last={last}
            total={total}
            perPage={PER_PAGE}
            onChange={(p) => setPage(p)}
          />
        </div>
      )}

      {/* 新建 / 编辑弹窗 */}
      {formOpen && (
        <ModalShell title={editingId == null ? '新建文章' : '编辑文章'} onClose={() => setFormOpen(false)}>
          <div className="space-y-3.5">
            <div>
              <label className={labelCls} style={labelStyle}>标题 *</label>
              <input
                className={inputCls}
                style={inputStyle}
                value={form.title}
                maxLength={120}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="文章标题（≤120 字）"
              />
            </div>
            <div>
              <label className={labelCls} style={labelStyle}>分类</label>
              <select
                className={inputCls}
                style={inputStyle}
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
              >
                {CATEGORY_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                {form.category && !CATEGORY_OPTIONS.includes(form.category) && (
                  <option value={form.category}>{form.category}</option>
                )}
              </select>
            </div>
            <div>
              <label className={labelCls} style={labelStyle}>正文 *（纯文本，换行生效）</label>
              <textarea
                className={inputCls}
                style={inputStyle}
                rows={10}
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="支持 \n 换行…"
              />
            </div>
            <div className="flex gap-3">
              <div className="flex-1">
                <label className={labelCls} style={labelStyle}>作者</label>
                <input
                  className={inputCls}
                  style={inputStyle}
                  value={form.author}
                  onChange={(e) => setForm({ ...form, author: e.target.value })}
                />
              </div>
              <div className="flex-1">
                <label className={labelCls} style={labelStyle}>状态</label>
                <select
                  className={inputCls}
                  style={inputStyle}
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: Number(e.target.value) })}
                >
                  <option value={1}>已发布</option>
                  <option value={0}>草稿</option>
                </select>
              </div>
            </div>
          </div>
          <ModalFooter
            onClose={() => setFormOpen(false)}
            onConfirm={submitForm}
            loading={saving}
            confirmText={editingId == null ? '创建' : '保存'}
          />
        </ModalShell>
      )}

      {/* 删除确认弹窗 */}
      {deleting && (
        <ModalShell title="删除文章" onClose={() => !deleteBusy && setDeleting(null)}>
          <p className="text-sm leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
            确认删除《{deleting.title}》？删除后前台公告页将不可见（软删，数据保留）。
          </p>
          <ModalFooter
            onClose={() => !deleteBusy && setDeleting(null)}
            onConfirm={confirmDelete}
            loading={deleteBusy}
            confirmText="删除"
          />
        </ModalShell>
      )}
    </div>
  );
}
