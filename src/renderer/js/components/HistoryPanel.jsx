import { useMemo, useState } from 'react';
import {
  Check, X, Trash2, Search, History as HistoryIcon, Clock, Copy, FileCode2, CircleAlert,
} from 'lucide-react';
import { cn, dayLabel, formatClock, formatDuration, summarizeSql } from '../utils.js';

export default function HistoryPanel({ history, onOpen, onDelete, onRequestClear, onCopy, openContextMenu }) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return history;
    return history.filter((h) =>
      [h.sql, h.connectionName, h.database, h.error].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [history, q]);

  const groups = useMemo(() => {
    const out = [];
    for (const item of filtered) {
      const label = dayLabel(item.executedAt);
      let group = out[out.length - 1];
      if (!group || group.label !== label) {
        group = { label, items: [] };
        out.push(group);
      }
      group.items.push(item);
    }
    return out;
  }, [filtered]);

  return (
    <div className="panel" data-testid="panel-history">
      <div className="panel-head">
        <div>
          <div className="panel-eyebrow">最近执行</div>
          <h2 className="panel-title">
            查询历史
            {history.length > 0 ? <span className="panel-count">{history.length}</span> : null}
          </h2>
        </div>
        <button
          type="button"
          className="panel-add"
          onClick={onRequestClear}
          disabled={history.length === 0}
          title="清空查询历史"
          aria-label="清空查询历史"
          data-testid="history-clear"
        >
          <Trash2 size={15} />
        </button>
      </div>

      {history.length > 0 ? (
        <div className="side-search">
          <Search size={14} className="side-search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索 SQL 或连接"
            aria-label="搜索历史"
          />
          {query ? (
            <button type="button" className="side-search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="panel-body">
        {history.length === 0 ? (
          <div className="side-empty">
            <div className="empty-orb">
              <HistoryIcon size={25} strokeWidth={1.7} />
            </div>
            <div className="side-empty-title">还没有查询记录</div>
            <p className="side-empty-text">执行过的 SQL 会自动保存在这里，方便随时回顾、复制并重新运行。</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="side-empty compact">
            <div className="side-empty-title">没有匹配的历史记录</div>
            <p className="side-empty-text">换一个关键词试试。</p>
          </div>
        ) : (
          groups.map((group) => (
            <div key={group.label} className="hist-group">
              <div className="hist-group-label">
                <span>{group.label}</span>
                <span className="hist-group-count">{group.items.length}</span>
              </div>
              {group.items.map((item) => (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  className={cn('hist-item', item.status === 'error' && 'failed')}
                  onClick={() => onOpen(item)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpen(item);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    openContextMenu(e, [
                      { label: '在新标签页中打开', icon: FileCode2, onClick: () => onOpen(item) },
                      { label: '复制 SQL', icon: Copy, onClick: () => onCopy(item.sql, 'SQL') },
                      { divider: true },
                      { label: '删除这条记录', icon: Trash2, danger: true, onClick: () => onDelete(item.id) },
                    ]);
                  }}
                  data-testid="history-item"
                >
                  <span className={cn('hist-status', item.status)}>
                    {item.status === 'success' ? <Check size={11} strokeWidth={3} /> : <X size={11} strokeWidth={3} />}
                  </span>
                  <div className="hist-main">
                    <div className="hist-sql">{summarizeSql(item.sql, 150)}</div>
                    <div className="hist-meta">
                      <span className="hist-time"><Clock size={10} />{formatClock(item.executedAt)}</span>
                      <span>{formatDuration(item.durationMs)}</span>
                      {item.status === 'success' && item.rowCount > 0 ? <span>{item.rowCount} 行</span> : null}
                      {item.database ? <span className="hist-db">{item.database}</span> : null}
                    </div>
                    {item.status === 'error' ? (
                      <div className="hist-error"><CircleAlert size={11} /><span>{item.error || '执行失败'}</span></div>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="hist-del"
                    title="删除记录"
                    aria-label="删除记录"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(item.id);
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}
            </div>
          ))
        )}
      </div>
      {history.length > 0 ? (
        <div className="panel-tip">
          <span>点击记录在新标签页中打开</span>
          <span className="panel-tip-sep">·</span>
          <span>最多保留 300 条</span>
        </div>
      ) : null}
    </div>
  );
}
