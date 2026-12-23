import { useMemo, useState } from 'react';
import { Database, MoreHorizontal, Plus, Search, Plug, X } from 'lucide-react';
import { cn, connColor } from '../utils.js';
import { Spinner } from './ui.jsx';

export default function ConnectionsPanel({
  connections, connected, connecting, explorerConnId,
  onOpenNew, onCardClick, onOpenMenu,
}) {
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!q) return connections;
    return connections.filter((c) =>
      [c.name, c.host, c.user, c.database, `${c.host}:${c.port}`].some((v) => String(v || '').toLowerCase().includes(q))
    );
  }, [connections, q]);

  return (
    <div className="panel" data-testid="panel-connections">
      <div className="panel-head">
        <div>
          <div className="panel-eyebrow">工作区</div>
          <h2 className="panel-title">
            数据库连接
            {connections.length > 0 ? <span className="panel-count">{connections.length}</span> : null}
          </h2>
        </div>
        <button type="button" className="panel-add" onClick={onOpenNew} title="新建连接" aria-label="新建连接" data-testid="new-connection">
          <Plus size={17} />
        </button>
      </div>

      {connections.length > 0 ? (
        <div className="side-search">
          <Search size={14} className="side-search-icon" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索连接"
            aria-label="搜索连接"
            data-testid="connection-search"
          />
          {query ? (
            <button type="button" className="side-search-clear" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={12} />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="panel-body">
        {connections.length === 0 ? (
          <div className="side-empty">
            <div className="empty-orb">
              <Database size={25} strokeWidth={1.7} />
            </div>
            <div className="side-empty-title">还没有保存的连接</div>
            <p className="side-empty-text">添加一个 MySQL 连接，开始浏览数据库对象、编写并执行 SQL。</p>
            <button type="button" className="btn btn-side-primary" onClick={onOpenNew} data-testid="empty-new-connection">
              <Plus size={15} />
              新建连接
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="side-empty compact">
            <div className="side-empty-title">没有匹配的连接</div>
            <p className="side-empty-text">试试搜索名称、主机地址或用户名。</p>
          </div>
        ) : (
          filtered.map((conn) => {
            const info = connected[conn.id];
            const isConnected = Boolean(info);
            const isBusy = Boolean(connecting[conn.id]);
            const hex = connColor(conn.color);
            return (
              <div
                key={conn.id}
                role="button"
                tabIndex={0}
                className={cn('conn-card', isConnected && 'connected', explorerConnId === conn.id && isConnected && 'current')}
                onClick={() => onCardClick(conn)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onCardClick(conn);
                  }
                }}
                title={isConnected ? '点击浏览对象' : '点击连接数据库'}
                data-testid={`conn-card-${conn.name}`}
              >
                <div
                  className="conn-avatar"
                  style={{ backgroundColor: `${hex}1f`, color: hex, borderColor: `${hex}33` }}
                >
                  <Database size={16} strokeWidth={2} />
                </div>
                <div className="conn-main">
                  <div className="conn-name-row">
                    <span className="conn-name">{conn.name}</span>
                    {isBusy ? <Spinner size={13} /> : null}
                  </div>
                  <div className="conn-addr">{conn.host}:{conn.port}</div>
                  <div className="conn-foot">
                    <span className="conn-user">{conn.user}</span>
                    {isConnected ? (
                      <>
                        <span className="conn-chip ok"><span className="pulse-dot" />在线</span>
                        {info.currentDatabase ? (
                          <span className="conn-chip db" title={`当前数据库：${info.currentDatabase}`}>
                            <Database size={9} />
                            {info.currentDatabase}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="conn-chip"><Plug size={9} />未连接</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="conn-more"
                  aria-label="连接操作"
                  title="更多操作"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenMenu(e, conn);
                  }}
                  data-testid={`conn-more-${conn.name}`}
                >
                  <MoreHorizontal size={16} />
                </button>
              </div>
            );
          })
        )}
      </div>

      {connections.length > 0 ? (
        <div className="panel-footer">
          <button type="button" className="panel-footer-btn" onClick={onOpenNew}>
            <Plus size={14} />
            新建连接
          </button>
        </div>
      ) : null}
    </div>
  );
}
