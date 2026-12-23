import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown, ChevronRight, Database, Eye, FolderOpen, KeyRound, Plug, RefreshCw, Search,
  Table2, X, Columns3, Copy, FileCode2, Play, CircleAlert, ArrowRight, FolderSearch,
} from 'lucide-react';
import { api, describeError } from '../api.js';
import { cn, quoteId } from '../utils.js';
import { Spinner } from './ui.jsx';

function omitPrefix(obj, prefix) {
  const next = {};
  for (const k of Object.keys(obj)) {
    if (!k.startsWith(prefix)) next[k] = obj[k];
  }
  return next;
}

export default function ExplorerPanel({
  connected, explorerConnId, dbsState, showSystemDbs,
  onSelectConn, onLoadDatabases, onRefreshDatabases, onGoConnections,
  onOpenTable, onOpenStructure, onGenerateSelect, onUseDatabase, onCopy, openContextMenu, onNotify,
}) {
  const [filter, setFilter] = useState('');
  const [expandedDbs, setExpandedDbs] = useState({});
  const [expandedTables, setExpandedTables] = useState({});
  const [selectedTable, setSelectedTable] = useState(null);
  const [tableState, setTableState] = useState({});
  const [colState, setColState] = useState({});
  const tableStateRef = useRef(tableState);
  tableStateRef.current = tableState;
  const colStateRef = useRef(colState);
  colStateRef.current = colState;
  const tablePromises = useRef(new Map());
  const colPromises = useRef(new Map());

  const connectedList = useMemo(() => Object.values(connected), [connected]);
  const conn = explorerConnId && connected[explorerConnId] ? explorerConnId : null;
  const info = conn ? connected[conn] : null;
  const q = filter.trim().toLowerCase();

  useEffect(() => {
    setFilter('');
    setSelectedTable(null);
  }, [conn]);

  // 首次进入或连接后加载数据库列表
  useEffect(() => {
    if (!conn) return;
    if (!dbsState || (!dbsState.loaded && !dbsState.loading)) {
      onLoadDatabases(conn);
    }
  }, [conn, dbsState, onLoadDatabases]);

  const loadTables = useCallback(async (connectionId, db, force = false) => {
    const key = `${connectionId}::${db}`;
    if (!force) {
      const cur = tableStateRef.current[key];
      if (cur && (cur.loaded || cur.loading)) return;
      if (tablePromises.current.has(key)) return tablePromises.current.get(key);
    }
    setTableState((prev) => ({
      ...prev,
      [key]: { loading: true, loaded: false, error: null, items: force ? prev[key]?.items || [] : [] },
    }));
    const p = (async () => {
      try {
        const items = await api.tables(connectionId, db);
        setTableState((prev) => ({ ...prev, [key]: { loading: false, loaded: true, items, error: null } }));
      } catch (err) {
        const d = describeError(err);
        setTableState((prev) => ({ ...prev, [key]: { loading: false, loaded: false, items: [], error: d } }));
      } finally {
        tablePromises.current.delete(key);
      }
    })();
    tablePromises.current.set(key, p);
    return p;
  }, []);

  const loadColumns = useCallback(async (connectionId, db, table, force = false) => {
    const key = `${connectionId}::${db}::${table}`;
    if (!force) {
      const cur = colStateRef.current[key];
      if (cur && (cur.loaded || cur.loading)) return;
      if (colPromises.current.has(key)) return colPromises.current.get(key);
    }
    setColState((prev) => ({
      ...prev,
      [key]: { loading: true, loaded: false, error: null, items: force ? prev[key]?.items || [] : [] },
    }));
    const p = (async () => {
      try {
        const items = await api.columns(connectionId, db, table);
        setColState((prev) => ({ ...prev, [key]: { loading: false, loaded: true, items, error: null } }));
      } catch (err) {
        const d = describeError(err);
        setColState((prev) => ({ ...prev, [key]: { loading: false, loaded: false, items: [], error: d } }));
      } finally {
        colPromises.current.delete(key);
      }
    })();
    colPromises.current.set(key, p);
    return p;
  }, []);

  const toggleDb = (connectionId, db) => {
    const key = `${connectionId}::${db}`;
    const open = Boolean(expandedDbs[key]);
    setExpandedDbs((prev) => ({ ...prev, [key]: !open }));
    if (!open) loadTables(connectionId, db);
  };

  const toggleTableCols = (connectionId, db, table) => {
    const key = `${connectionId}::${db}::${table}`;
    const open = Boolean(expandedTables[key]);
    setExpandedTables((prev) => ({ ...prev, [key]: !open }));
    if (!open) loadColumns(connectionId, db, table);
  };

  const handleRefresh = () => {
    if (!conn) return;
    const prefix = `${conn}::`;
    setTableState((prev) => omitPrefix(prev, prefix));
    setColState((prev) => omitPrefix(prev, prefix));
    setExpandedTables((prev) => omitPrefix(prev, prefix));
    setSelectedTable(null);
    tableStateRef.current = omitPrefix(tableStateRef.current, prefix);
    colStateRef.current = omitPrefix(colStateRef.current, prefix);
    onRefreshDatabases(conn);
    // 重新加载当前展开的数据库
    Object.keys(expandedDbs).forEach((key) => {
      if (key.startsWith(prefix) && expandedDbs[key]) loadTables(conn, key.slice(prefix.length), true);
    });
  };

  const dbs = dbsState && dbsState.items ? dbsState.items : [];
  const visibleDbs = useMemo(() => {
    return dbs.filter((d) => !d.system || showSystemDbs || (q && d.name.toLowerCase().includes(q)));
  }, [dbs, showSystemDbs, q]);

  // 搜索时自动加载所有可见数据库的表，以便按表名过滤
  useEffect(() => {
    if (!q || !conn || !dbsState || !dbsState.loaded) return;
    visibleDbs.forEach((db) => {
      const key = `${conn}::${db.name}`;
      const st = tableStateRef.current[key];
      if (!st || (!st.loaded && !st.loading && !st.error)) loadTables(conn, db.name);
    });
  }, [q, conn, dbsState, visibleDbs, loadTables]);

  const tableCountLabel = (dbName) => {
    const st = tableState[`${conn}::${dbName}`];
    if (!st || !st.loaded) return null;
    return st.items.length;
  };

  const dbMenu = (e, db) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenu(e, [
      {
        label: '设为当前数据库',
        icon: Database,
        disabled: info && info.currentDatabase === db.name,
        onClick: () => onUseDatabase(conn, db.name),
      },
      { label: '复制数据库名', icon: Copy, onClick: () => onCopy(db.name, '数据库名') },
      { divider: true },
      {
        label: '刷新此数据库',
        icon: RefreshCw,
        onClick: () => {
          setExpandedDbs((prev) => ({ ...prev, [`${conn}::${db.name}`]: true }));
          loadTables(conn, db.name, true);
        },
      },
    ]);
  };

  const tableMenu = (e, db, table) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedTable(`${conn}::${db.name}::${table.name}`);
    openContextMenu(e, [
      { label: '浏览数据', icon: Play, onClick: () => onOpenTable(conn, db.name, table.name, table.type), testId: 'ctx-browse-table' },
      { label: '查看结构', icon: Columns3, onClick: () => onOpenStructure(conn, db.name, table.name), testId: 'ctx-structure-table' },
      { label: '生成 SELECT 语句', icon: FileCode2, onClick: () => onGenerateSelect(conn, db.name, table.name) },
      { divider: true },
      { label: '复制表名', icon: Copy, onClick: () => onCopy(table.name, '表名') },
      { label: '复制限定名', icon: Copy, onClick: () => onCopy(`${quoteId(db.name)}.${quoteId(table.name)}`, '限定名') },
      {
        label: '刷新字段',
        icon: RefreshCw,
        onClick: () => {
          setExpandedTables((prev) => ({ ...prev, [`${conn}::${db.name}::${table.name}`]: true }));
          loadColumns(conn, db.name, table.name, true);
        },
      },
    ]);
  };

  const groupMenu = (e, db, groupLabel) => {
    e.preventDefault();
    e.stopPropagation();
    openContextMenu(e, [
      { label: `复制${groupLabel}数量`, icon: Copy, onClick: () => onCopy(String(tableCountLabel(db.name) || 0), '数量') },
    ]);
  };

  const renderDbChildren = (db) => {
    const dbKey = `${conn}::${db.name}`;
    const st = tableState[dbKey];
    if (!st || (st.loading && !st.loaded)) {
      return (
        <div className="tree-hint" style={{ paddingLeft: 34 }}>
          <Spinner size={12} /> 正在读取数据表…
        </div>
      );
    }
    if (st.error) {
      return (
        <div className="tree-hint error" style={{ paddingLeft: 28 }}>
          <CircleAlert size={12} />
          <span className="tree-hint-text" title={st.error.message}>{st.error.message || '读取失败'}</span>
          <button type="button" className="tree-retry" onClick={() => loadTables(conn, db.name, true)}>重试</button>
        </div>
      );
    }
    const items = st.items || [];
    if (items.length === 0) return <div className="tree-hint" style={{ paddingLeft: 34 }}>这个数据库里还没有表</div>;

    const dbMatches = q && db.name.toLowerCase().includes(q);
    const matchTable = (t) => !q || dbMatches || t.name.toLowerCase().includes(q) || String(t.comment || '').toLowerCase().includes(q);
    const tables = items.filter((t) => t.type === 'table' && matchTable(t));
    const views = items.filter((t) => t.type === 'view' && matchTable(t));
    if (q && tables.length === 0 && views.length === 0) return null;

    const renderTable = (t) => {
      const tKey = `${conn}::${db.name}::${t.name}`;
      const open = Boolean(expandedTables[tKey]);
      const cs = colState[tKey];
      const Icon = t.type === 'view' ? Eye : Table2;
      return (
        <div key={t.name} className="tree-branch">
          <div
            className={cn('tree-row table', selectedTable === tKey && 'selected')}
            style={{ paddingLeft: 20 }}
            onClick={() => setSelectedTable(tKey)}
            onDoubleClick={() => onOpenTable(conn, db.name, t.name, t.type)}
            onContextMenu={(e) => tableMenu(e, db, t)}
            title={`${db.name}.${t.name}${t.comment ? ` · ${t.comment}` : ''}\n双击浏览数据，右键查看更多操作`}
            data-testid={`tree-table-${t.name}`}
          >
            <button
              type="button"
              className="tree-chevron"
              aria-label={open ? '收起字段' : '展开字段'}
              onClick={(e) => {
                e.stopPropagation();
                toggleTableCols(conn, db.name, t.name);
              }}
            >
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
            <Icon size={14} className={cn('tree-icon', t.type === 'view' && 'view')} />
            <span className="tree-label">{t.name}</span>
            {t.type === 'view' ? <span className="tree-tag">视图</span> : null}
          </div>
          {open ? (
            !cs || (cs.loading && !cs.loaded) ? (
              <div className="tree-hint col" style={{ paddingLeft: 48 }}>
                <Spinner size={12} /> 正在读取字段…
              </div>
            ) : cs.error ? (
              <div className="tree-hint error col" style={{ paddingLeft: 44 }}>
                <CircleAlert size={12} />
                <span className="tree-hint-text">读取字段失败</span>
                <button type="button" className="tree-retry" onClick={() => loadColumns(conn, db.name, t.name, true)}>重试</button>
              </div>
            ) : (cs.items || []).length === 0 ? (
              <div className="tree-hint col" style={{ paddingLeft: 48 }}>没有字段</div>
            ) : (
              cs.items.map((c) => (
                <div
                  key={c.name}
                  className="tree-row col"
                  style={{ paddingLeft: 34 }}
                  title={`${c.name} · ${c.type}${c.nullable ? '' : ' NOT NULL'}${c.key ? ` · ${c.key}` : ''}${c.comment ? `\n${c.comment}` : ''}`}
                >
                  <span className="col-name">{c.name}</span>
                  <span className="col-type">{c.type}</span>
                  {c.key === 'PRI' ? <KeyRound size={11} className="col-key pri" /> : c.key ? <span className="col-key-badge">{c.key}</span> : null}
                </div>
              ))
            )
          ) : null}
        </div>
      );
    };

    return (
      <>
        {tables.length > 0 ? (
          <div className="tree-group">
            <div className="tree-row group" style={{ paddingLeft: 18 }} onContextMenu={(e) => groupMenu(e, db, '表')}>
              <FolderOpen size={13} className="tree-icon" />
              <span className="group-label">表</span>
              <span className="group-count">{tables.length}</span>
            </div>
            {tables.map(renderTable)}
          </div>
        ) : null}
        {views.length > 0 ? (
          <div className="tree-group">
            <div className="tree-row group" style={{ paddingLeft: 18 }} onContextMenu={(e) => groupMenu(e, db, '视图')}>
              <FolderOpen size={13} className="tree-icon" />
              <span className="group-label">视图</span>
              <span className="group-count">{views.length}</span>
            </div>
            {views.map(renderTable)}
          </div>
        ) : null}
      </>
    );
  };

  return (
    <div className="panel" data-testid="panel-explorer">
      <div className="panel-head">
        <div>
          <div className="panel-eyebrow">当前连接</div>
          <h2 className="panel-title">对象浏览</h2>
        </div>
        <button
          type="button"
          className="panel-add"
          onClick={handleRefresh}
          disabled={!conn}
          title="刷新数据库与数据表"
          aria-label="刷新"
          data-testid="explorer-refresh"
        >
          <RefreshCw size={15} />
        </button>
      </div>

      {connectedList.length === 0 ? (
        <div className="panel-body">
          <div className="side-empty">
            <div className="empty-orb">
              <FolderSearch size={25} strokeWidth={1.7} />
            </div>
            <div className="side-empty-title">还没有在线连接</div>
            <p className="side-empty-text">连接到一个 MySQL 数据库后，这里会展示数据库、数据表、视图与字段结构。</p>
            <button type="button" className="btn btn-side-primary" onClick={onGoConnections}>
              <Plug size={14} />
              前往连接
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="explorer-toolbar">
            <div className="side-select-wrap">
              <span className="side-select-dot" />
              <select
                value={conn || ''}
                onChange={(e) => onSelectConn(e.target.value)}
                aria-label="选择连接"
                data-testid="explorer-conn-select"
              >
                {connectedList.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} · MySQL {String(c.version || '').split('-')[0]}
                  </option>
                ))}
              </select>
              <ChevronDown size={14} className="side-select-chevron" />
            </div>
            <div className="explorer-search-row">
              <div className="side-search inline">
                <Search size={14} className="side-search-icon" />
                <input
                  type="text"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="搜索数据库或表"
                  aria-label="搜索数据库或表"
                  data-testid="explorer-filter"
                />
                {filter ? (
                  <button type="button" className="side-search-clear" onClick={() => setFilter('')} aria-label="清空搜索">
                    <X size={12} />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="panel-body tree-scroll">
            {(!dbsState || (dbsState.loading && !dbsState.loaded)) ? (
              <div className="tree-skeleton">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="tree-skeleton-row" style={{ width: `${68 - i * 7}%` }} />
                ))}
                <div className="tree-hint" style={{ paddingLeft: 14 }}><Spinner size={12} /> 正在读取数据库…</div>
              </div>
            ) : dbsState.error ? (
              <div className="side-empty compact">
                <div className="side-empty-title">读取数据库失败</div>
                <p className="side-empty-text">{dbsState.error.message}</p>
                <button type="button" className="btn btn-side-primary" onClick={() => onLoadDatabases(conn, true)}>
                  <RefreshCw size={13} /> 重试
                </button>
              </div>
            ) : visibleDbs.length === 0 ? (
              <div className="side-empty compact">
                <div className="side-empty-title">没有可显示的数据库</div>
                <p className="side-empty-text">当前用户可能没有可见的数据库权限，或系统数据库已被隐藏。</p>
              </div>
            ) : (
              <>
                <div className="tree-root-label">
                  <span>{info ? info.name : 'MySQL'}</span>
                  <span className="tree-root-meta">MySQL {String(info?.version || '').split('-')[0]}</span>
                </div>
                {visibleDbs.map((db) => {
                  const key = `${conn}::${db.name}`;
                  const open = q ? true : Boolean(expandedDbs[key]);
                  const count = tableCountLabel(db.name);
                  const children = open ? renderDbChildren(db) : null;
                  const hiddenByFilter = q && open && children === null;
                  if (hiddenByFilter) return null;
                  return (
                    <div key={db.name} className="tree-branch">
                      <div
                        className={cn('tree-row db', info && info.currentDatabase === db.name && 'current')}
                        onClick={() => toggleDb(conn, db.name)}
                        onContextMenu={(e) => dbMenu(e, db)}
                        title={`${db.name}${db.charset ? ` · ${db.charset}` : ''}${db.system ? ' · 系统数据库' : ''}`}
                        data-testid={`tree-db-${db.name}`}
                      >
                        <button
                          type="button"
                          className="tree-chevron"
                          aria-label={open ? '收起数据库' : '展开数据库'}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleDb(conn, db.name);
                          }}
                        >
                          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        </button>
                        <Database size={14} className={cn('tree-icon', info && info.currentDatabase === db.name && 'current')} />
                        <span className="tree-label">{db.name}</span>
                        {info && info.currentDatabase === db.name ? <span className="tree-tag current">当前</span> : null}
                        {db.system ? <span className="tree-tag muted">系统</span> : null}
                        {count !== null ? <span className="tree-count">{count}</span> : null}
                      </div>
                      {children}
                    </div>
                  );
                })}
              </>
            )}
          </div>
          <div className="panel-tip">
            <span>双击数据表浏览数据</span>
            <span className="panel-tip-sep">·</span>
            <span>右键查看更多操作</span>
          </div>
        </>
      )}
    </div>
  );
}
