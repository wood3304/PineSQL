import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Plug, Unplug, Pencil, Copy, Trash2, FolderTree, Wifi, Columns3, FileCode2, Database,
} from 'lucide-react';
import { api, describeError } from './api.js';
import {
  uid, titleFromSql, quoteId, qualifiedName, summarizeSql, isDdlSql, isDatabaseDdl, connColor,
} from './utils.js';
import { BrandMark, ContextMenu, ConfirmModal, Spinner, Toasts } from './components/ui.jsx';
import TitleBar from './components/TitleBar.jsx';
import Rail from './components/Rail.jsx';
import TabBar from './components/TabBar.jsx';
import ConnectionsPanel from './components/ConnectionsPanel.jsx';
import ExplorerPanel from './components/ExplorerPanel.jsx';
import HistoryPanel from './components/HistoryPanel.jsx';
import SnippetsPanel from './components/SnippetsPanel.jsx';
import Welcome from './components/Welcome.jsx';
import QueryWorkspace from './components/QueryWorkspace.jsx';
import StructureWorkspace from './components/StructureWorkspace.jsx';
import ConnectionModal from './components/ConnectionModal.jsx';
import SnippetModal from './components/SnippetModal.jsx';
import SettingsModal from './components/SettingsModal.jsx';

const INITIAL_SETTINGS = {
  theme: 'light',
  editorFontSize: 14,
  editorWordWrap: false,
  maxRows: 2000,
  showSystemDbs: false,
  confirmDangerous: true,
};

const WELCOME_TAB = { id: 'welcome', type: 'welcome', title: '开始' };

let tabSeq = 0;
function nextTabId(prefix = 'q') {
  tabSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${tabSeq}`;
}

function omitPrefix(obj, prefix) {
  const next = {};
  for (const key of Object.keys(obj)) {
    if (!key.startsWith(prefix)) next[key] = obj[key];
  }
  return next;
}

export default function App() {
  const [booting, setBooting] = useState(true);
  const [connections, setConnections] = useState([]);
  const [connected, setConnected] = useState({});
  const [connecting, setConnecting] = useState({});
  const [panel, setPanel] = useState('connections');
  const [explorerConnId, setExplorerConnId] = useState(null);
  const [explorerVersion, setExplorerVersion] = useState(0);
  const [schemaVersion, setSchemaVersion] = useState(0);
  const [themeSetting, setThemeSetting] = useState('light');
  const [resolvedTheme, setResolvedTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));
  const [settings, setSettings] = useState(INITIAL_SETTINGS);
  const [tabs, setTabs] = useState([WELCOME_TAB]);
  const [activeTabId, setActiveTabId] = useState('welcome');
  const [history, setHistory] = useState([]);
  const [snippets, setSnippets] = useState([]);
  const [dbsByConn, setDbsByConn] = useState({});
  const [schemaByDb, setSchemaByDb] = useState({});
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [contextMenu, setContextMenu] = useState(null);
  const [appInfo, setAppInfo] = useState(null);

  // 用 ref 保存最新值，供异步回调与全局事件读取
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef(activeTabId);
  activeTabIdRef.current = activeTabId;
  const connectedRef = useRef(connected);
  connectedRef.current = connected;
  const connectionsRef = useRef(connections);
  connectionsRef.current = connections;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const historyRef = useRef(history);
  historyRef.current = history;
  const dbsRef = useRef(dbsByConn);
  dbsRef.current = dbsByConn;
  const schemaByDbRef = useRef(schemaByDb);
  schemaByDbRef.current = schemaByDb;
  const explorerConnRef = useRef(explorerConnId);
  explorerConnRef.current = explorerConnId;
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const dbLoadingRef = useRef(new Set());
  const schemaLoadingRef = useRef(new Set());
  const connectingRef = useRef({});
  const runningTabsRef = useRef(new Set());
  const actionsRef = useRef({});

  // ---------- Toast ----------
  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((message, opts = {}) => {
    const id = uid('toast');
    const type = opts.type || 'info';
    const duration = opts.duration !== undefined ? opts.duration : type === 'error' ? 7500 : type === 'success' ? 4200 : 5000;
    setToasts((prev) => [...prev.slice(-3), { id, type, message, ...opts }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, duration);
  }, []);

  const openContextMenu = useCallback((event, items) => {
    if (event && event.preventDefault) event.preventDefault();
    if (event && event.stopPropagation) event.stopPropagation();
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }, []);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  // ---------- 主题 ----------
  const applyTheme = useCallback(async (setting) => {
    let resolved = setting === 'dark' ? 'dark' : 'light';
    try {
      const res = await api.setTheme(setting);
      if (res && res.resolved) resolved = res.resolved;
      else if (setting === 'system' && window.matchMedia) {
        resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
    } catch (_) {
      if (setting === 'system' && window.matchMedia) {
        resolved = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      }
    }
    document.documentElement.dataset.theme = resolved;
    try {
      localStorage.setItem('pinesql-theme', resolved);
    } catch (_) {
      /* ignore */
    }
    setThemeSetting(setting);
    setResolvedTheme(resolved);
    return resolved;
  }, []);

  useEffect(() => {
    if (themeSetting !== 'system' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [themeSetting, applyTheme]);

  const handleToggleTheme = useCallback(async () => {
    const next = resolvedTheme === 'dark' ? 'light' : 'dark';
    await applyTheme(next);
    try {
      const nextSettings = await api.updateSettings({ theme: next });
      setSettings(nextSettings);
    } catch (_) {
      /* ignore */
    }
  }, [applyTheme, resolvedTheme]);

  const handleUpdateSettings = useCallback(async (patch) => {
    const prevSettings = settingsRef.current;
    setSettings((prev) => ({ ...prev, ...patch }));
    if (patch.theme !== undefined) applyTheme(patch.theme);
    try {
      const next = await api.updateSettings(patch);
      setSettings(next);
    } catch (err) {
      setSettings(prevSettings);
      if (patch.theme !== undefined) applyTheme(prevSettings.theme);
      pushToast('保存设置失败', { type: 'error', detail: describeError(err).message });
    }
  }, [applyTheme, pushToast]);

  // ---------- 启动加载 ----------
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [info, conns, hist, snips, st] = await Promise.all([
          api.info(), api.listConnections(), api.listHistory(), api.listSnippets(), api.getSettings(),
        ]);
        if (!alive) return;
        setAppInfo(info);
        setConnections(conns);
        setHistory(hist);
        setSnippets(snips);
        setSettings(st);
        const map = {};
        (info.connected || []).forEach((i) => { map[i.id] = i; });
        setConnected(map);
        const firstId = Object.keys(map)[0] || null;
        if (firstId) setExplorerConnId(firstId);
        await applyTheme(st.theme);
      } catch (err) {
        if (alive) pushToast('初始化失败', { type: 'error', detail: describeError(err).message });
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => { alive = false; };
  }, [applyTheme, pushToast]);

  // 主进程事件：快捷键、连接状态变化
  useEffect(() => {
    api.onShortcut((key) => {
      const fn = actionsRef.current[key];
      if (fn) fn();
    });
    api.onConnectionStatus((info) => {
      if (!info || !info.id) return;
      if (info.connected) {
        setConnected((prev) => ({ ...prev, [info.id]: { ...(prev[info.id] || {}), ...info } }));
        setExplorerConnId((prev) => (prev && prev !== info.id && connectedRef.current[prev] ? prev : info.id));
      } else {
        setConnected((prev) => {
          if (!prev[info.id]) return prev;
          const next = { ...prev };
          delete next[info.id];
          return next;
        });
      }
    });
  }, []);

  // ---------- 数据库缓存 ----------
  const loadDatabases = useCallback(async (connId, force = false) => {
    if (!connId) return [];
    const cur = dbsRef.current[connId];
    if (!force && cur && cur.loaded) return cur.items || [];
    if (dbLoadingRef.current.has(connId)) return (cur && cur.items) || [];
    dbLoadingRef.current.add(connId);
    setDbsByConn((prev) => ({
      ...prev,
      [connId]: {
        loading: true,
        loaded: Boolean(prev[connId] && prev[connId].loaded),
        items: (prev[connId] && prev[connId].items) || [],
        error: null,
      },
    }));
    try {
      const items = await api.databases(connId);
      setDbsByConn((prev) => ({ ...prev, [connId]: { loading: false, loaded: true, items, error: null } }));
      return items;
    } catch (err) {
      const d = describeError(err);
      setDbsByConn((prev) => ({ ...prev, [connId]: { loading: false, loaded: false, items: [], error: d } }));
      return [];
    } finally {
      dbLoadingRef.current.delete(connId);
    }
  }, []);

  const ensureSchema = useCallback(async (connId, database) => {
    if (!connId || !database) return;
    const key = `${connId}::${database}`;
    const cur = schemaByDbRef.current[key];
    if (cur && cur.tables) return;
    if (schemaLoadingRef.current.has(key)) return;
    schemaLoadingRef.current.add(key);
    setSchemaByDb((prev) => ({ ...prev, [key]: { tables: null, loading: true } }));
    try {
      const data = await api.schema(connId, database);
      setSchemaByDb((prev) => ({ ...prev, [key]: { tables: data.tables || [], loading: false } }));
    } catch (_) {
      setSchemaByDb((prev) => ({ ...prev, [key]: { tables: [], loading: false, error: true } }));
    } finally {
      schemaLoadingRef.current.delete(key);
    }
  }, []);

  const invalidateSchema = useCallback((connId, database) => {
    const prefix = database ? `${connId}::${database}` : `${connId}::`;
    const next = omitPrefix(schemaByDbRef.current, prefix);
    schemaByDbRef.current = next;
    setSchemaByDb(next);
  }, []);

  const refreshDatabases = useCallback((connId) => {
    invalidateSchema(connId, '');
    setSchemaVersion((v) => v + 1);
    loadDatabases(connId, true);
  }, [invalidateSchema, loadDatabases]);

  // ---------- 连接管理 ----------
  const connectTo = useCallback(async (id, opts = {}) => {
    if (!id || connectingRef.current[id]) return null;
    connectingRef.current[id] = true;
    setConnecting((prev) => ({ ...prev, [id]: true }));
    try {
      const res = await api.connect(id);
      const info = res.info;
      setConnected((prev) => ({ ...prev, [id]: info }));
      setExplorerConnId(id);
      setPanel('explorer');
      loadDatabases(id, true);
      if (!opts.silent) {
        pushToast(`已连接到 ${info.name}`, {
          type: 'success',
          detail: `MySQL ${info.version}${info.currentDatabase ? ` · 当前数据库 ${info.currentDatabase}` : ''}`,
        });
      }
      return info;
    } catch (err) {
      const d = describeError(err);
      pushToast('连接失败', { type: 'error', detail: d.message, hint: d.hint });
      return null;
    } finally {
      connectingRef.current[id] = false;
      setConnecting((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  }, [loadDatabases, pushToast]);

  const disconnectFrom = useCallback(async (id) => {
    try {
      await api.disconnect(id);
    } catch (err) {
      pushToast('断开连接失败', { type: 'error', detail: describeError(err).message });
    }
    const remaining = Object.keys(connectedRef.current).filter((k) => k !== id);
    setConnected((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDbsByConn((prev) => omitPrefix(prev, `${id}::`));
    invalidateSchema(id, '');
    setExplorerConnId((prev) => (prev === id ? remaining[0] || null : prev));
    pushToast('已断开连接', { type: 'info' });
  }, [invalidateSchema, pushToast]);

  const testExistingConnection = useCallback(async (conn) => {
    try {
      const res = await api.testConnection({
        id: conn.id, host: conn.host, port: conn.port, user: conn.user, database: conn.database, ssl: conn.ssl, passwordTouched: false,
      });
      if (res.ok) {
        pushToast('连接正常', { type: 'success', detail: `MySQL ${res.version} · ${res.latencyMs} ms` });
      } else {
        pushToast('连接测试失败', { type: 'error', detail: res.error.message, hint: res.error.hint });
      }
    } catch (err) {
      const d = describeError(err);
      pushToast('连接测试失败', { type: 'error', detail: d.message, hint: d.hint });
    }
  }, [pushToast]);

  const duplicateConnection = useCallback(async (conn) => {
    try {
      const copy = await api.duplicateConnection(conn.id);
      setConnections(await api.listConnections());
      pushToast('已复制连接', { type: 'success', detail: copy.name });
    } catch (err) {
      pushToast('复制连接失败', { type: 'error', detail: describeError(err).message });
    }
  }, [pushToast]);

  const requestDeleteConnection = useCallback((conn) => {
    setModal({
      type: 'confirm',
      config: {
        title: '删除连接',
        message: `确定要删除连接「${conn.name}」吗？`,
        detail: '保存的主机、用户名与密码将从本机移除，已有的查询历史会继续保留。',
        confirmLabel: '删除连接',
        danger: true,
        icon: 'trash',
        onConfirm: async () => {
          try {
            await api.removeConnection(conn.id);
            const wasConnected = Boolean(connectedRef.current[conn.id]);
            if (wasConnected) {
              const remaining = Object.keys(connectedRef.current).filter((k) => k !== conn.id);
              setConnected((prev) => {
                const next = { ...prev };
                delete next[conn.id];
                return next;
              });
              setExplorerConnId((prev) => (prev === conn.id ? remaining[0] || null : prev));
            }
            setDbsByConn((prev) => omitPrefix(prev, `${conn.id}::`));
            invalidateSchema(conn.id, '');
            setConnections(await api.listConnections());
            pushToast('连接已删除', { type: 'success' });
          } catch (err) {
            pushToast('删除连接失败', { type: 'error', detail: describeError(err).message });
          }
        },
      },
    });
  }, [invalidateSchema, pushToast]);

  const openConnectionMenu = useCallback((event, conn) => {
    if (event && event.preventDefault) event.preventDefault();
    if (event && event.stopPropagation) event.stopPropagation();
    const isConn = Boolean(connectedRef.current[conn.id]);
    const items = [];
    if (isConn) {
      items.push({ label: '浏览对象', icon: FolderTree, onClick: () => { setExplorerConnId(conn.id); setPanel('explorer'); } });
    } else {
      items.push({ label: '连接', icon: Plug, onClick: () => connectTo(conn.id) });
    }
    items.push({ label: '测试连接', icon: Wifi, onClick: () => testExistingConnection(conn) });
    if (isConn) items.push({ label: '断开连接', icon: Unplug, onClick: () => disconnectFrom(conn.id) });
    items.push({ divider: true });
    items.push({ label: '编辑连接', icon: Pencil, onClick: () => setModal({ type: 'connection', connection: conn }), testId: 'ctx-edit-connection' });
    items.push({ label: '复制连接', icon: Copy, onClick: () => duplicateConnection(conn) });
    items.push({ divider: true });
    items.push({ label: '删除连接', icon: Trash2, danger: true, onClick: () => requestDeleteConnection(conn), testId: 'ctx-delete-connection' });
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }, [connectTo, disconnectFrom, duplicateConnection, requestDeleteConnection, testExistingConnection]);

  const handleConnectionCardClick = useCallback((conn) => {
    if (connectedRef.current[conn.id]) {
      setExplorerConnId(conn.id);
      setPanel('explorer');
    } else {
      connectTo(conn.id);
    }
  }, [connectTo]);

  const handleConnectionSaved = useCallback(async (connection, meta) => {
    setModal(null);
    try {
      setConnections(await api.listConnections());
    } catch (_) {
      /* ignore */
    }
    if (meta.connectAfter) {
      const info = await connectTo(connection.id, { silent: true });
      if (info) {
        pushToast(meta.wasConnected ? '连接已更新并重新连接' : '连接已保存并连接', {
          type: 'success',
          detail: `${connection.name} · MySQL ${info.version}`,
        });
      }
    } else {
      pushToast('连接已保存', { type: 'success', detail: connection.name });
    }
  }, [connectTo, pushToast]);

  // ---------- 标签页 ----------
  const patchTab = useCallback((id, patch) => {
    setTabs((prev) => prev.map((t) => {
      if (t.id !== id) return t;
      const next = typeof patch === 'function' ? patch(t) : patch;
      return { ...t, ...next };
    }));
  }, []);

  const defaultConnId = useCallback(() => {
    const map = connectedRef.current;
    const active = tabsRef.current.find((t) => t.id === activeTabIdRef.current);
    if (active && active.connectionId && map[active.connectionId]) return active.connectionId;
    if (explorerConnRef.current && map[explorerConnRef.current]) return explorerConnRef.current;
    const keys = Object.keys(map);
    return keys[0] || null;
  }, []);

  const openQueryTab = useCallback((opts = {}) => {
    const id = nextTabId('q');
    const connectionId = opts.connectionId !== undefined ? opts.connectionId : defaultConnId();
    const tab = {
      id,
      type: 'query',
      title: opts.title || '未命名查询',
      sql: opts.sql || '',
      savedSql: opts.savedSql !== undefined ? opts.savedSql : '',
      snippetId: opts.snippetId || null,
      snippetName: opts.snippetName || '',
      snippetDescription: opts.snippetDescription || '',
      connectionId: connectionId || null,
      tableRef: opts.tableRef || null,
      autoRun: Boolean(opts.autoRun),
      running: false,
      result: null,
      resultSql: '',
    };
    setTabs((prev) => [...prev, tab]);
    setActiveTabId(id);
    return id;
  }, [defaultConnId]);

  const removeTab = useCallback((tabId) => {
    const prev = tabsRef.current;
    const idx = prev.findIndex((t) => t.id === tabId);
    if (idx < 0) return;
    const next = prev.filter((t) => t.id !== tabId);
    tabsRef.current = next;
    setTabs(next);
    if (activeTabIdRef.current === tabId) {
      const neighbor = next[idx] || next[idx - 1] || next[0] || WELCOME_TAB;
      activeTabIdRef.current = neighbor.id;
      setActiveTabId(neighbor.id);
    }
  }, []);

  const closeTab = useCallback((tabId) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab || tab.type === 'welcome') return;
    if (tab.type === 'query' && tab.running) {
      if (tab.connectionId) api.cancelQuery(tab.connectionId).catch(() => {});
      removeTab(tabId);
      return;
    }
    const dirty = tab.type === 'query' && tab.sql.trim() && tab.sql !== (tab.savedSql || '');
    if (dirty) {
      setModal({
        type: 'confirm',
        config: {
          title: '关闭查询标签页',
          message: `「${tab.title}」中有尚未保存为 SQL 片段的内容。`,
          detail: '关闭后，这个标签页中的 SQL 将会丢失。可以先点击编辑器右上角的星标保存为片段。',
          confirmLabel: '仍然关闭',
          cancelLabel: '继续编辑',
          danger: true,
          icon: 'alert',
          onConfirm: async () => { removeTab(tabId); },
        },
      });
      return;
    }
    removeTab(tabId);
  }, [removeTab]);

  const newQuery = useCallback(() => {
    if (modalRef.current) return;
    openQueryTab({ title: '未命名查询' });
  }, [openQueryTab]);

  actionsRef.current = {
    n: newQuery,
    t: newQuery,
    w: () => {
      if (modalRef.current) return;
      const id = activeTabIdRef.current;
      if (id && id !== 'welcome') closeTab(id);
    },
  };

  const handleChangeSql = useCallback((tabId, value) => {
    patchTab(tabId, { sql: value });
  }, [patchTab]);

  const handleSelectConnection = useCallback((tabId, connId) => {
    patchTab(tabId, { connectionId: connId, result: null, resultSql: '', autoRun: false });
  }, [patchTab]);

  // ---------- 查询执行 ----------
  const runTab = useCallback(async (tabId, sqlInput, opts = {}) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab || tab.type !== 'query') return;
    if (runningTabsRef.current.has(tabId)) return;
    const sql = String(sqlInput === undefined ? tab.sql : sqlInput || '');
    if (!sql.trim()) {
      pushToast('请输入要执行的 SQL', { type: 'info' });
      return;
    }
    const connId = tab.connectionId;
    if (!connId || !connectedRef.current[connId]) {
      pushToast('尚未连接数据库', { type: 'error', detail: '请先在工具栏选择一个已连接的数据库，或到左侧连接一个 MySQL 服务。' });
      patchTab(tabId, { autoRun: false });
      return;
    }
    runningTabsRef.current.add(tabId);
    patchTab(tabId, { running: true, autoRun: false, resultSql: sql });

    let res;
    try {
      res = await api.executeQuery({ connectionId: connId, sql, maxRows: settingsRef.current.maxRows });
    } catch (err) {
      const d = describeError(err);
      res = {
        ok: false, results: [], error: { ...d, sqlMessage: d.message }, durationMs: 0,
        database: null, serverVersion: '', connectionAlive: true, statementCount: 0,
      };
    }
    runningTabsRef.current.delete(tabId);
    patchTab(tabId, { running: false, autoRun: false, result: res, resultSql: sql });

    if (res && res.ok) {
      setConnected((prev) => {
        if (!prev[connId]) return prev;
        const cur = prev[connId];
        return {
          ...prev,
          [connId]: {
            ...cur,
            currentDatabase: res.database !== undefined ? res.database : cur.currentDatabase,
            version: res.serverVersion || cur.version,
          },
        };
      });
    }

    api.listHistory().then(setHistory).catch(() => {});

    if (res && res.ok && isDdlSql(sql)) {
      const dbDdl = isDatabaseDdl(sql);
      invalidateSchema(connId, dbDdl ? '' : (res.database || ''));
      setSchemaVersion((v) => v + 1);
      setExplorerVersion((v) => v + 1);
      if (dbDdl) {
        setDbsByConn((prev) => ({
          ...prev,
          [connId]: { ...(prev[connId] || { items: [], loading: false, error: null }), loaded: false },
        }));
      }
    }
  }, [invalidateSchema, patchTab, pushToast]);

  const stopTab = useCallback(async (tabId) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab || !tab.running || !tab.connectionId) return;
    try {
      await api.cancelQuery(tab.connectionId);
    } catch (err) {
      pushToast('取消查询失败', { type: 'error', detail: describeError(err).message });
    }
  }, [pushToast]);

  const handleUseDatabase = useCallback(async (connId, database) => {
    if (!connId || !connectedRef.current[connId]) return;
    try {
      const info = await api.useDatabase(connId, database || '');
      setConnected((prev) => ({ ...prev, [connId]: { ...(prev[connId] || {}), ...info } }));
      if (database) pushToast(`当前数据库已切换为 ${database}`, { type: 'info', duration: 2600 });
    } catch (err) {
      const d = describeError(err);
      pushToast('切换数据库失败', { type: 'error', detail: d.message, hint: d.hint });
    }
  }, [pushToast]);

  const handleCopy = useCallback(async (text, label) => {
    try {
      await api.copyText(text == null ? '' : text);
      const preview = summarizeSql(String(text == null ? '' : text), 40);
      pushToast(`已复制${label || ''}`, { type: 'success', detail: preview });
    } catch (err) {
      pushToast('复制失败', { type: 'error', detail: describeError(err).message });
    }
  }, [pushToast]);

  // ---------- 对象浏览操作 ----------
  const openTableTab = useCallback((connId, database, table) => {
    const sql = `SELECT * FROM ${qualifiedName(database, table)} LIMIT 200;`;
    openQueryTab({
      title: table,
      sql,
      // 自动生成的浏览 SQL 视为初始内容：用户未改动时关闭标签页无需确认
      savedSql: sql,
      connectionId: connId,
      autoRun: true,
      tableRef: { database, table },
    });
  }, [openQueryTab]);

  const loadStructure = useCallback(async (tabId, connId, database, table) => {
    patchTab(tabId, { loading: true });
    try {
      const data = await api.structure(connId, database, table);
      patchTab(tabId, { data, loading: false, error: null });
    } catch (err) {
      const d = describeError(err);
      const cur = tabsRef.current.find((t) => t.id === tabId);
      if (cur && cur.data) {
        patchTab(tabId, { loading: false, error: null });
        pushToast('刷新表结构失败', { type: 'error', detail: d.message, hint: d.hint });
      } else {
        patchTab(tabId, { loading: false, error: d });
      }
    }
  }, [patchTab, pushToast]);

  const openStructureTab = useCallback((connId, database, table) => {
    const existing = tabsRef.current.find(
      (t) => t.type === 'structure' && t.connectionId === connId && t.database === database && t.table === table
    );
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const id = nextTabId('st');
    const tab = {
      id, type: 'structure', title: `${table} · 结构`, connectionId: connId, database, table,
      data: null, loading: true, error: null,
    };
    const next = [...tabsRef.current, tab];
    tabsRef.current = next;
    setTabs(next);
    setActiveTabId(id);
    loadStructure(id, connId, database, table);
  }, [loadStructure]);

  const refreshStructure = useCallback((tabId) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab || tab.type !== 'structure') return;
    loadStructure(tabId, tab.connectionId, tab.database, tab.table);
  }, [loadStructure]);

  const generateSelect = useCallback(async (connId, database, table) => {
    let cols;
    try {
      cols = await api.columns(connId, database, table);
    } catch (err) {
      const d = describeError(err);
      pushToast('生成 SELECT 失败', { type: 'error', detail: d.message, hint: d.hint });
      return;
    }
    if (!cols || cols.length === 0) {
      pushToast('该表没有字段，无法生成 SELECT', { type: 'info' });
      return;
    }
    const fieldList = cols.length > 40
      ? '*'
      : cols.map((c) => `  ${quoteId(c.name)}`).join(',\n');
    const sql = `SELECT\n${fieldList}\nFROM ${qualifiedName(database, table)}\nLIMIT 200;`;
    openQueryTab({ title: `${table} · SELECT`, sql, connectionId: connId });
  }, [openQueryTab, pushToast]);

  // ---------- 历史与片段 ----------
  const openHistoryEntry = useCallback((entry, fromPanel = true) => {
    const connId = connectedRef.current[entry.connectionId] ? entry.connectionId : defaultConnId();
    openQueryTab({ title: titleFromSql(entry.sql), sql: entry.sql, connectionId: connId });
    if (!fromPanel) setPanel('history');
  }, [defaultConnId, openQueryTab]);

  const deleteHistory = useCallback(async (id) => {
    try {
      await api.removeHistory(id);
      setHistory((prev) => prev.filter((h) => h.id !== id));
    } catch (err) {
      pushToast('删除历史记录失败', { type: 'error', detail: describeError(err).message });
    }
  }, [pushToast]);

  const requestClearHistory = useCallback(() => {
    if (historyRef.current.length === 0) return;
    setModal({
      type: 'confirm',
      config: {
        title: '清空查询历史',
        message: `确定要清空全部 ${historyRef.current.length} 条查询历史吗？`,
        detail: '此操作不可撤销，已保存的 SQL 片段不会受影响。',
        confirmLabel: '清空历史',
        danger: true,
        icon: 'trash',
        onConfirm: async () => {
          try {
            await api.clearHistory();
            setHistory([]);
            pushToast('查询历史已清空', { type: 'success' });
          } catch (err) {
            pushToast('清空历史失败', { type: 'error', detail: describeError(err).message });
          }
        },
      },
    });
  }, [pushToast]);

  const openSnippet = useCallback((snippet) => {
    const existing = tabsRef.current.find((t) => t.type === 'query' && t.snippetId === snippet.id);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    openQueryTab({
      title: snippet.name,
      sql: snippet.sql,
      savedSql: snippet.sql,
      snippetId: snippet.id,
      snippetName: snippet.name,
      snippetDescription: snippet.description || '',
      connectionId: defaultConnId(),
    });
  }, [defaultConnId, openQueryTab]);

  const handleSnippetSaved = useCallback(async (saved, meta, fromTabId) => {
    setModal(null);
    try {
      setSnippets(await api.listSnippets());
    } catch (_) {
      /* ignore */
    }
    if (fromTabId) {
      const tab = tabsRef.current.find((t) => t.id === fromTabId);
      if (tab) {
        patchTab(fromTabId, {
          snippetId: saved.id,
          snippetName: saved.name,
          snippetDescription: saved.description || '',
          savedSql: tab.sql,
          title: saved.name,
        });
      }
    }
    pushToast(meta && meta.existing ? '片段已更新' : '片段已保存', { type: 'success', detail: saved.name });
  }, [patchTab, pushToast]);

  const handleSaveSnippetClick = useCallback(async (tabId) => {
    const tab = tabsRef.current.find((t) => t.id === tabId);
    if (!tab) return;
    if (!tab.sql.trim()) {
      pushToast('当前标签页没有可保存的 SQL', { type: 'info' });
      return;
    }
    if (tab.snippetId) {
      try {
        const saved = await api.saveSnippet({
          id: tab.snippetId,
          name: tab.snippetName || tab.title,
          description: tab.snippetDescription || '',
          sql: tab.sql,
        });
        setSnippets(await api.listSnippets());
        patchTab(tabId, { savedSql: tab.sql, snippetName: saved.name, title: saved.name });
        pushToast('片段已更新', { type: 'success', detail: saved.name });
      } catch (err) {
        const d = describeError(err);
        pushToast('更新片段失败', { type: 'error', detail: d.message, hint: d.hint });
      }
    } else {
      setModal({
        type: 'snippet',
        config: {
          snippet: null,
          initialName: tab.title && tab.title !== '未命名查询' ? tab.title : titleFromSql(tab.sql),
          initialDescription: '',
          initialSql: tab.sql,
          fromTabId: tabId,
        },
      });
    }
  }, [patchTab, pushToast]);

  const newSnippet = useCallback(() => {
    setModal({ type: 'snippet', config: { snippet: null, initialName: '', initialDescription: '', initialSql: '', fromTabId: null } });
  }, []);

  const editSnippet = useCallback((snippet) => {
    setModal({ type: 'snippet', config: { snippet, fromTabId: null } });
  }, []);

  const requestDeleteSnippet = useCallback((snippet) => {
    setModal({
      type: 'confirm',
      config: {
        title: '删除 SQL 片段',
        message: `确定要删除片段「${snippet.name}」吗？`,
        detail: '删除后无法恢复；已经打开的查询标签页不会受到影响。',
        confirmLabel: '删除片段',
        danger: true,
        icon: 'trash',
        onConfirm: async () => {
          try {
            await api.removeSnippet(snippet.id);
            setSnippets(await api.listSnippets());
            setTabs((prev) => prev.map((t) => (
              t.snippetId === snippet.id ? { ...t, snippetId: null, snippetName: '', snippetDescription: '' } : t
            )));
            pushToast('片段已删除', { type: 'success' });
          } catch (err) {
            pushToast('删除片段失败', { type: 'error', detail: describeError(err).message });
          }
        },
      },
    });
  }, [pushToast]);

  // ---------- 渲染 ----------
  if (booting) {
    return (
      <div className="boot-screen">
        <BrandMark size={46} />
        <div className="boot-title">PineSQL</div>
        <div className="boot-loading"><Spinner size={16} /> 正在准备工作区…</div>
      </div>
    );
  }

  const activeTab = tabs.find((t) => t.id === activeTabId) || tabs[0] || WELCOME_TAB;
  const effectiveExplorerConn = explorerConnId && connected[explorerConnId] ? explorerConnId : (Object.keys(connected)[0] || null);

  let activeSchemaTables = null;
  if (activeTab.type === 'query' && activeTab.connectionId && connected[activeTab.connectionId]) {
    const db = connected[activeTab.connectionId].currentDatabase || '';
    const entry = schemaByDb[`${activeTab.connectionId}::${db}`];
    activeSchemaTables = entry ? entry.tables : null;
  }

  const renderModal = () => {
    if (!modal) return null;
    if (modal.type === 'connection') {
      return (
        <ConnectionModal
          connection={modal.connection}
          isConnected={Boolean(modal.connection && connected[modal.connection.id])}
          onClose={() => setModal(null)}
          onSaved={handleConnectionSaved}
        />
      );
    }
    if (modal.type === 'snippet') {
      return (
        <SnippetModal
          config={modal.config}
          onClose={() => setModal(null)}
          onSaved={(saved, meta) => handleSnippetSaved(saved, meta, modal.config.fromTabId)}
        />
      );
    }
    if (modal.type === 'settings') {
      return (
        <SettingsModal
          settings={settings}
          appInfo={appInfo}
          onUpdate={handleUpdateSettings}
          onClose={() => setModal(null)}
          onToast={pushToast}
        />
      );
    }
    if (modal.type === 'confirm') {
      return <ConfirmModal config={modal.config} onClose={() => setModal(null)} />;
    }
    return null;
  };

  const connectedCount = Object.keys(connected).length;

  return (
    <div className="app">
      <TitleBar
        resolvedTheme={resolvedTheme}
        onToggleTheme={handleToggleTheme}
        connectedCount={connectedCount}
        onOpenSettings={() => setModal({ type: 'settings' })}
      />
      <div className="app-body">
        <Rail
          panel={panel}
          onPanelChange={setPanel}
          onOpenSettings={() => setModal({ type: 'settings' })}
          settingsOpen={Boolean(modal && modal.type === 'settings')}
        />
        <aside className="side-panel">
          {/* 面板保持挂载，仅隐藏非当前面板，这样对象树展开状态、搜索词在切换后不会丢失 */}
          <div className="side-slot" hidden={panel !== 'connections'}>
            <ConnectionsPanel
              connections={connections}
              connected={connected}
              connecting={connecting}
              explorerConnId={effectiveExplorerConn}
              onOpenNew={() => setModal({ type: 'connection', connection: null })}
              onCardClick={handleConnectionCardClick}
              onOpenMenu={openConnectionMenu}
            />
          </div>
          <div className="side-slot" hidden={panel !== 'explorer'}>
            <ExplorerPanel
              key={`${effectiveExplorerConn || 'none'}-${explorerVersion}`}
              connected={connected}
              explorerConnId={effectiveExplorerConn}
              dbsState={effectiveExplorerConn ? dbsByConn[effectiveExplorerConn] : null}
              showSystemDbs={settings.showSystemDbs}
              onSelectConn={setExplorerConnId}
              onLoadDatabases={loadDatabases}
              onRefreshDatabases={refreshDatabases}
              onGoConnections={() => setPanel('connections')}
              onOpenTable={openTableTab}
              onOpenStructure={openStructureTab}
              onGenerateSelect={generateSelect}
              onUseDatabase={handleUseDatabase}
              onCopy={handleCopy}
              openContextMenu={openContextMenu}
            />
          </div>
          <div className="side-slot" hidden={panel !== 'history'}>
            <HistoryPanel
              history={history}
              onOpen={(entry) => openHistoryEntry(entry, true)}
              onDelete={deleteHistory}
              onRequestClear={requestClearHistory}
              onCopy={handleCopy}
              openContextMenu={openContextMenu}
            />
          </div>
          <div className="side-slot" hidden={panel !== 'snippets'}>
            <SnippetsPanel
              snippets={snippets}
              onOpen={openSnippet}
              onNew={newSnippet}
              onEdit={editSnippet}
              onDelete={requestDeleteSnippet}
              onCopy={handleCopy}
              openContextMenu={openContextMenu}
            />
          </div>
        </aside>

        <main className="main">
          <TabBar
            tabs={tabs}
            activeTabId={activeTab.id}
            onSelect={setActiveTabId}
            onClose={closeTab}
            onNewQuery={newQuery}
          />
          <div className="workspace-shell">
            <div className="workspace-card">
              {activeTab.type === 'welcome' ? (
                <Welcome
                  connections={connections}
                  connected={connected}
                  connecting={connecting}
                  history={history}
                  snippets={snippets}
                  onNewConnection={() => setModal({ type: 'connection', connection: null })}
                  onCardClick={handleConnectionCardClick}
                  onNewQuery={newQuery}
                  onOpenHistory={(entry) => openHistoryEntry(entry, false)}
                  onPanelChange={setPanel}
                />
              ) : null}
              {activeTab.type === 'query' ? (
                <QueryWorkspace
                  key={activeTab.id}
                  tab={activeTab}
                  connected={connected}
                  dbsByConn={dbsByConn}
                  schemaTables={activeSchemaTables}
                  schemaVersion={schemaVersion}
                  settings={settings}
                  onChangeSql={handleChangeSql}
                  onRun={runTab}
                  onExplain={runTab}
                  onStop={stopTab}
                  onSaveSnippet={handleSaveSnippetClick}
                  onSelectConnection={handleSelectConnection}
                  onUseDatabase={handleUseDatabase}
                  onNeedDatabases={loadDatabases}
                  onNeedSchema={ensureSchema}
                  onToast={pushToast}
                  onOpenConnections={() => setPanel('connections')}
                />
              ) : null}
              {activeTab.type === 'structure' ? (
                <StructureWorkspace
                  key={activeTab.id}
                  tab={activeTab}
                  onRefresh={refreshStructure}
                  onBrowse={openTableTab}
                  onCopy={handleCopy}
                  onToast={pushToast}
                />
              ) : null}
            </div>
          </div>
        </main>
      </div>

      {contextMenu ? <ContextMenu menu={contextMenu} onClose={closeContextMenu} /> : null}
      {renderModal()}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
