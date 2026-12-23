import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format as formatSql } from 'sql-formatter';
import {
  Play, Square, Sparkles, Bookmark, ChevronDown, Database, Plug, Unplug, ListTree, Info,
} from 'lucide-react';
import SqlEditor from '../SqlEditor.jsx';
import ResultPanel from './ResultView.jsx';
import { cn, inferTableName } from '../utils.js';
import { Spinner } from './ui.jsx';

export default function QueryWorkspace({
  tab, connected, dbsByConn, schemaTables, schemaVersion, settings,
  onChangeSql, onRun, onExplain, onStop, onSaveSnippet, onSelectConnection, onUseDatabase,
  onNeedDatabases, onNeedSchema, onToast, onOpenConnections,
}) {
  const rootRef = useRef(null);
  const editorRef = useRef(null);
  const [editorHeight, setEditorHeight] = useState(300);
  const [cursor, setCursor] = useState({ line: 1, col: 1, selected: 0, total: 0 });

  const info = tab.connectionId ? connected[tab.connectionId] : null;
  const isConnected = Boolean(info);
  const currentDb = info && info.currentDatabase ? info.currentDatabase : '';
  const connectedList = useMemo(() => Object.values(connected), [connected]);
  const dbsState = tab.connectionId ? dbsByConn[tab.connectionId] : null;

  // 加载数据库列表与自动补全结构
  useEffect(() => {
    if (isConnected) onNeedDatabases(tab.connectionId);
  }, [isConnected, tab.connectionId, onNeedDatabases]);

  useEffect(() => {
    if (isConnected && currentDb) onNeedSchema(tab.connectionId, currentDb);
  }, [isConnected, tab.connectionId, currentDb, schemaVersion, onNeedSchema]);

  // 由“浏览数据 / 生成并运行”等操作创建时自动执行一次
  useEffect(() => {
    if (!tab.autoRun) return undefined;
    const timer = setTimeout(() => {
      onRun(tab.id, tab.sql, { auto: true });
    }, 80);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRun = useCallback(() => {
    if (tab.running) return;
    const sql = editorRef.current ? editorRef.current.getExecutableSql() : '';
    if (!sql || !sql.trim()) {
      onToast('没有可执行的 SQL', { type: 'info', detail: '请输入 SQL，或先选中要执行的部分。' });
      return;
    }
    onRun(tab.id, sql);
  }, [onRun, onToast, tab.id, tab.running]);

  const handleExplain = () => {
    if (tab.running) return;
    const sql = editorRef.current ? editorRef.current.getExecutableSql() : '';
    if (!sql || !sql.trim()) {
      onToast('没有可解释的 SQL', { type: 'info', detail: '请输入或选中一条要查看执行计划的 SQL。' });
      return;
    }
    const cleaned = sql.trim().replace(/;+\s*$/, '');
    const explainSql = /^explain\b/i.test(cleaned) ? cleaned : `EXPLAIN ${cleaned}`;
    onExplain(tab.id, explainSql);
  };

  const handleFormat = () => {
    const source = tab.sql || '';
    if (!source.trim()) {
      onToast('没有需要格式化的 SQL', { type: 'info' });
      return;
    }
    try {
      const formatted = formatSql(source, {
        language: 'mysql',
        keywordCase: 'upper',
        tabWidth: 2,
        linesBetweenQueries: 2,
      });
      if (formatted !== source) onChangeSql(tab.id, formatted);
      onToast('已格式化 SQL', { type: 'success' });
    } catch (err) {
      onToast('格式化失败', { type: 'error', detail: '请检查 SQL 语法是否完整，再试一次。' });
    }
  };

  const startResize = (e) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = editorHeight;
    const containerH = rootRef.current ? rootRef.current.clientHeight : 700;
    const maxH = Math.max(180, containerH - 200);
    document.body.classList.add('resizing-v');
    const onMove = (ev) => {
      const next = Math.min(maxH, Math.max(140, startH + ev.clientY - startY));
      setEditorHeight(next);
    };
    const onUp = () => {
      document.body.classList.remove('resizing-v');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const dbOptions = useMemo(() => {
    const items = dbsState && dbsState.items ? dbsState.items : [];
    const list = items.filter((d) => !d.system || settings.showSystemDbs || d.name === currentDb);
    if (currentDb && !list.some((d) => d.name === currentDb)) {
      return [{ name: currentDb, system: false }, ...list];
    }
    return list;
  }, [dbsState, settings.showSystemDbs, currentDb]);

  const schemaMap = useMemo(() => {
    const map = {};
    (schemaTables || []).forEach((t) => {
      map[t.name] = (t.columns || []).map((c) => c.name);
    });
    return map;
  }, [schemaTables]);

  const exportTableName = tab.tableRef
    ? `${tab.tableRef.database}.${tab.tableRef.table}`
    : inferTableName(tab.resultSql || tab.sql);

  return (
    <div className="ws-root" ref={rootRef} data-testid="query-workspace">
      <div className="ws-toolbar">
        <div className="tb-left">
          <div className={cn('select-wrap tb-conn', !isConnected && 'offline')} title={isConnected ? `已连接：${info.name} · MySQL ${info.version}` : '当前标签页尚未连接数据库'}>
            {isConnected ? <span className="tb-dot online" /> : <Unplug size={14} className="tb-offline-icon" />}
            <select
              value={isConnected ? tab.connectionId : ''}
              onChange={(e) => {
                if (e.target.value) onSelectConnection(tab.id, e.target.value);
              }}
              disabled={connectedList.length === 0 || tab.running}
              aria-label="选择连接"
              data-testid="query-conn-select"
            >
              {!isConnected ? (
                <option value="">{connectedList.length === 0 ? '未连接数据库' : '选择已连接的数据库'}</option>
              ) : null}
              {connectedList.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <ChevronDown size={14} className="select-chevron" />
          </div>
          <div className="tb-sep" />
          <div className={cn('select-wrap tb-db', !isConnected && 'disabled')} title={isConnected ? '切换当前数据库（USE）' : '请先连接数据库'}>
            <Database size={14} className="tb-db-icon" />
            <select
              value={currentDb}
              onChange={(e) => {
                if (e.target.value && e.target.value !== currentDb) onUseDatabase(tab.connectionId, e.target.value);
              }}
              disabled={!isConnected || tab.running || !dbsState || (dbsState.loading && !dbsState.loaded)}
              aria-label="选择数据库"
              data-testid="query-db-select"
            >
              {!currentDb ? (
                <option value="">
                  {!isConnected ? '未选择数据库' : dbsState && dbsState.loading && !dbsState.loaded ? '加载数据库…' : '选择数据库'}
                </option>
              ) : null}
              {!isConnected && currentDb ? <option value={currentDb}>{currentDb}</option> : null}
              {isConnected ? dbOptions.map((d) => (
                <option key={d.name} value={d.name}>{d.name}</option>
              )) : null}
            </select>
            <ChevronDown size={14} className="select-chevron" />
          </div>
        </div>

        <div className="tb-right">
          <button
            type="button"
            className="btn btn-primary run-btn"
            onClick={handleRun}
            disabled={tab.running || !isConnected}
            title={!isConnected ? '请先选择一个已连接的数据库' : '运行当前语句或选中的 SQL（Ctrl + Enter）'}
            data-testid="run-btn"
          >
            {tab.running ? <Spinner size={15} /> : <Play size={14} fill="currentColor" strokeWidth={1.5} />}
            {tab.running ? '运行中' : '运行'}
            <kbd className="run-kbd">Ctrl ↵</kbd>
          </button>
          {tab.running ? (
            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => onStop(tab.id)} data-testid="cancel-btn" title="取消当前查询">
              <Square size={11} fill="currentColor" />
              取消
            </button>
          ) : (
            <span className="tb-gap" />
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm tb-tool"
            onClick={handleExplain}
            disabled={tab.running || !isConnected}
            title="查看当前语句的执行计划（EXPLAIN）"
            data-testid="explain-btn"
          >
            <ListTree size={15} />
            解释
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm tb-tool"
            onClick={handleFormat}
            disabled={tab.running}
            title="格式化 SQL"
            data-testid="format-btn"
          >
            <Sparkles size={14} />
            格式化
          </button>
          <span className="tb-sep light" />
          <button
            type="button"
            className={cn('icon-btn tb-icon', tab.snippetId && 'starred')}
            onClick={() => onSaveSnippet(tab.id)}
            title={tab.snippetId ? `更新片段「${tab.snippetName || tab.title}」` : '保存为 SQL 片段'}
            aria-label="保存为 SQL 片段"
            data-testid="save-snippet-btn"
          >
            <Bookmark size={17} fill={tab.snippetId ? 'currentColor' : 'none'} />
          </button>
        </div>
      </div>

      {!isConnected ? (
        <div className="editor-banner">
          <Info size={14} />
          <span>
            {connectedList.length === 0
              ? '当前还没有在线连接。可以先编写 SQL 草稿，连接数据库后再运行。'
              : '当前标签页尚未连接到数据库，请在上方选择一个已连接的数据库。'}
          </span>
          <button type="button" className="link-btn" onClick={onOpenConnections}>
            <Plug size={13} /> 管理连接
          </button>
        </div>
      ) : null}

      <div className="editor-area" style={{ height: editorHeight }}>
        <SqlEditor
          key={tab.id}
          ref={editorRef}
          value={tab.sql}
          onChange={(val) => onChangeSql(tab.id, val)}
          onRun={handleRun}
          onCursor={setCursor}
          schema={schemaMap}
          fontSize={settings.editorFontSize}
          wordWrap={settings.editorWordWrap}
          placeholder="在这里输入 SQL，例如：SELECT * FROM users LIMIT 100;"
        />
      </div>
      <div className="editor-status">
        <div className="editor-status-left">
          <span>行 {cursor.line}，列 {cursor.col}</span>
          {cursor.selected > 0 ? <span className="es-selection">已选择 {cursor.selected} 个字符（运行选中内容）</span> : <span>共 {cursor.total} 个字符</span>}
        </div>
        <div className="editor-status-right">
          {tab.snippetId ? <span className="es-snippet">片段：{tab.snippetName || tab.title}</span> : null}
          <span>MySQL</span>
          <span className="es-dot" />
          <span>Ctrl + Enter 运行当前语句 · 选中可执行多条</span>
        </div>
      </div>

      <div
        className="splitter"
        onPointerDown={startResize}
        role="separator"
        aria-orientation="horizontal"
        title="拖动调整编辑器与结果区域的高度"
        data-testid="splitter"
      >
        <span className="splitter-grip" />
      </div>

      <ResultPanel
        result={tab.result}
        running={tab.running}
        defaultName={tab.tableRef ? tab.tableRef.table : 'query-result'}
        tableName={exportTableName}
        onToast={onToast}
      />
    </div>
  );
}
