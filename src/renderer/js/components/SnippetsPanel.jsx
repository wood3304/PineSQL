import { useMemo, useState } from 'react';
import {
  Bookmark, Plus, Search, X, Pencil, Trash2, Copy, FileCode2, BookOpen,
} from 'lucide-react';
import { summarizeSql, timeAgo } from '../utils.js';

export default function SnippetsPanel({ snippets, onOpen, onNew, onEdit, onDelete, onCopy, openContextMenu }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!q) return snippets;
    return snippets.filter((s) =>
      [s.name, s.description, s.sql].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [snippets, q]);

  const menuFor = (snippet) => [
    { label: '在新标签页中打开', icon: FileCode2, onClick: () => onOpen(snippet) },
    { label: '编辑片段', icon: Pencil, onClick: () => onEdit(snippet) },
    { label: '复制 SQL', icon: Copy, onClick: () => onCopy(snippet.sql, 'SQL') },
    { divider: true },
    { label: '删除片段', icon: Trash2, danger: true, onClick: () => onDelete(snippet) },
  ];

  return (
    <div className="panel" data-testid="panel-snippets">
      <div className="panel-head">
        <div>
          <div className="panel-eyebrow">常用查询</div>
          <h2 className="panel-title">
            SQL 片段
            {snippets.length > 0 ? <span className="panel-count">{snippets.length}</span> : null}
          </h2>
        </div>
        <button type="button" className="panel-add" onClick={onNew} title="新建 SQL 片段" aria-label="新建 SQL 片段" data-testid="snippet-new">
          <Plus size={17} />
        </button>
      </div>

      {snippets.length > 0 ? (
        <div className="side-search">
          <Search size={14} className="side-search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索片段"
            aria-label="搜索片段"
          />
          {query ? (
            <button type="button" className="side-search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="panel-body">
        {snippets.length === 0 ? (
          <div className="side-empty">
            <div className="empty-orb">
              <BookOpen size={25} strokeWidth={1.7} />
            </div>
            <div className="side-empty-title">收藏常用的 SQL</div>
            <p className="side-empty-text">把高频查询保存为片段，之后一键打开，无需重复编写。</p>
            <button type="button" className="btn btn-side-primary" onClick={onNew}>
              <Plus size={14} />
              新建片段
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="side-empty compact">
            <div className="side-empty-title">没有匹配的片段</div>
            <p className="side-empty-text">换一个关键词试试。</p>
          </div>
        ) : (
          filtered.map((snippet) => (
            <div
              key={snippet.id}
              role="button"
              tabIndex={0}
              className="snippet-card"
              onClick={() => onOpen(snippet)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onOpen(snippet);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                openContextMenu(e, menuFor(snippet));
              }}
              data-testid="snippet-card"
            >
              <div className="snippet-top">
                <span className="snippet-icon"><Bookmark size={14} /></span>
                <span className="snippet-name">{snippet.name}</span>
                <span className="snippet-actions">
                  <button
                    type="button"
                    className="mini-btn"
                    title="编辑片段"
                    aria-label="编辑片段"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEdit(snippet);
                    }}
                  >
                    <Pencil size={12} />
                  </button>
                  <button
                    type="button"
                    className="mini-btn danger"
                    title="删除片段"
                    aria-label="删除片段"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(snippet);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              </div>
              {snippet.description ? <div className="snippet-desc">{snippet.description}</div> : null}
              <div className="snippet-sql"><span>{summarizeSql(snippet.sql, 120)}</span></div>
              <div className="snippet-foot">
                <span>{timeAgo(snippet.updatedAt)}更新</span>
                <span className="snippet-open">打开 <span aria-hidden="true">→</span></span>
              </div>
            </div>
          ))
        )}
      </div>
      {snippets.length > 0 ? (
        <div className="panel-tip">
          <span>在查询标签页点击星标即可保存</span>
        </div>
      ) : null}
    </div>
  );
}
