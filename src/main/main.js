'use strict';

const {
  app, BrowserWindow, ipcMain, dialog, shell, clipboard, safeStorage, nativeTheme, Menu,
} = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const { Store } = require('./store');
const { DbManager, normalizeError } = require('./database');
const { exportResult } = require('./exporters');

// 允许测试时使用独立的数据目录，避免影响真实用户数据
if (process.env.PINESQL_DATA_DIR) {
  app.setPath('userData', process.env.PINESQL_DATA_DIR);
}
app.setName('PineSQL');
if (process.platform === 'win32') app.setAppUserModelId('com.pinesql.app');

const TITLEBAR_BG = '#0f1a16';

let mainWindow = null;
let store = null;
let db = null;
let dataDir = '';
let dataFile = '';

const gotLock = process.env.PINESQL_DATA_DIR ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function encryptionAvailable() {
  try {
    return safeStorage.isEncryptionAvailable();
  } catch (_) {
    return false;
  }
}

function encryptText(plain) {
  if (!encryptionAvailable()) return null;
  return safeStorage.encryptString(plain).toString('base64');
}

function decryptText(cipher) {
  if (!encryptionAvailable()) throw new Error('系统安全存储不可用');
  return safeStorage.decryptString(Buffer.from(cipher, 'base64'));
}

function ok(data) {
  return { ok: true, data };
}

function fail(err) {
  const base = normalizeError(err);
  if (err && err.code && !/^ERR_/.test(err.code)) base.code = err.code;
  if (err && err.hint) base.hint = err.hint;
  return { ok: false, error: base };
}

function register(channel, handler) {
  ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return ok(await handler(...args));
    } catch (err) {
      return fail(err);
    }
  });
}

function redactConnection(record) {
  if (!record) return null;
  return {
    id: record.id,
    name: record.name,
    host: record.host,
    port: record.port,
    user: record.user,
    database: record.database || '',
    ssl: Boolean(record.ssl),
    color: record.color || 'emerald',
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    hasPassword: Boolean(record.secret),
  };
}

function requireRecord(id) {
  const record = store.getConnection(id);
  if (!record) {
    const err = new Error('连接配置不存在，可能已被删除。');
    err.code = 'CONNECTION_NOT_FOUND';
    throw err;
  }
  return record;
}

function profileOf(record) {
  return {
    id: record.id,
    name: record.name,
    host: record.host,
    port: Number(record.port) || 3306,
    user: record.user,
    database: record.database || '',
    ssl: Boolean(record.ssl),
  };
}

function profileAndPassword(id) {
  const record = requireRecord(id);
  return { record, profile: profileOf(record), password: store.getConnectionPassword(record) };
}

function validateConnectionInput(input) {
  const host = String(input.host || '').trim();
  const user = String(input.user || '').trim();
  const port = Number(input.port);
  if (!host) throw new Error('请填写数据库主机地址。');
  if (!user) throw new Error('请填写用户名。');
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('端口号必须是 1 - 65535 之间的整数。');
}

function timestampName() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function registerIpc() {
  // ---------- 应用信息与窗口 ----------
  register('app:info', async () => ({
    version: app.getVersion(),
    name: app.getName(),
    platform: process.platform,
    dataDir,
    dataFile,
    isPackaged: app.isPackaged,
    encryptionAvailable: encryptionAvailable(),
    connected: db.listConnected(),
  }));

  register('app:setTheme', async (theme) => {
    nativeTheme.themeSource = ['light', 'dark', 'system'].includes(theme) ? theme : 'light';
    return { resolved: nativeTheme.shouldUseDarkColors ? 'dark' : 'light' };
  });

  register('app:showItemInFolder', async (filePath) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(filePath);
      return true;
    }
    if (dataFile && fs.existsSync(dataFile)) shell.showItemInFolder(dataFile);
    return false;
  });

  register('app:openDataDir', async () => {
    fs.mkdirSync(dataDir, { recursive: true });
    const err = await shell.openPath(dataDir);
    if (err) throw new Error(err);
    return true;
  });

  // ---------- 连接配置 ----------
  register('connections:list', async () => store.listConnections().map(redactConnection));

  register('connections:save', async (input) => {
    validateConnectionInput(input || {});
    const id = input.id;
    const wasConnected = Boolean(id && db.isConnected(id));
    if (wasConnected) await db.disconnect(id);
    const saved = store.saveConnection({
      id,
      name: input.name,
      host: input.host,
      port: input.port,
      user: input.user,
      database: input.database,
      ssl: input.ssl,
      color: input.color,
      password: typeof input.password === 'string' ? input.password : undefined,
      clearPassword: Boolean(input.clearPassword),
    });
    return { connection: redactConnection(saved), wasConnected };
  });

  register('connections:remove', async (id) => {
    await db.disconnect(id).catch(() => {});
    store.deleteConnection(id);
    return true;
  });

  register('connections:duplicate', async (id) => {
    const source = requireRecord(id);
    const now = Date.now();
    const copy = {
      ...source,
      id: `conn_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
      name: `${source.name} 副本`,
      createdAt: now,
      updatedAt: now,
    };
    store.data.connections.push(copy);
    store.save();
    return redactConnection(copy);
  });

  register('connections:test', async (input) => {
    validateConnectionInput(input || {});
    let password = '';
    const providedNew = typeof input.password === 'string' && (input.password.length > 0 || input.passwordTouched);
    if (providedNew) {
      password = input.password;
    } else if (input.id) {
      const existing = store.getConnection(input.id);
      if (existing) password = store.getConnectionPassword(existing);
    }
    const profile = {
      id: input.id || 'test',
      name: input.name || `${input.host}:${input.port}`,
      host: String(input.host).trim(),
      port: Number(input.port),
      user: String(input.user).trim(),
      database: String(input.database || '').trim(),
      ssl: Boolean(input.ssl),
    };
    return db.testConnection(profile, password);
  });

  register('connections:connect', async (id) => {
    const { profile, password } = profileAndPassword(id);
    const info = await db.connect(profile, password);
    return { info, redacted: redactConnection(store.getConnection(id)) };
  });

  register('connections:disconnect', async (id) => {
    await db.disconnect(id);
    return true;
  });

  register('connections:status', async () => db.listConnected());

  // ---------- 数据库元数据 ----------
  register('db:databases', async (id) => {
    const { profile, password } = profileAndPassword(id);
    return db.listDatabases(profile, password);
  });

  register('db:tables', async (id, database) => {
    if (!database) throw new Error('缺少数据库名称。');
    const { profile, password } = profileAndPassword(id);
    return db.listTables(profile, password, database);
  });

  register('db:structure', async (id, database, table) => {
    if (!database || !table) throw new Error('缺少数据库或表名称。');
    const { profile, password } = profileAndPassword(id);
    return db.getStructure(profile, password, database, table);
  });

  register('db:columns', async (id, database, table) => {
    if (!database || !table) throw new Error('缺少数据库或表名称。');
    const { profile, password } = profileAndPassword(id);
    return db.getColumns(profile, password, database, table);
  });

  register('db:schema', async (id, database) => {
    if (!database) return { database: '', tables: [] };
    const { profile, password } = profileAndPassword(id);
    return db.getSchema(profile, password, database);
  });

  register('db:use', async (id, database) => {
    return db.useDatabase(id, database || '');
  });

  // ---------- 查询执行 ----------
  register('query:execute', async (payload) => {
    const connectionId = payload && payload.connectionId;
    const sql = String((payload && payload.sql) || '');
    const record = connectionId ? store.getConnection(connectionId) : null;
    const result = await db.execute(connectionId, sql, { maxRows: payload && payload.maxRows });

    const skipHistory = ['EMPTY_QUERY', 'BUSY', 'NOT_CONNECTED'].includes(result.error && result.error.code);
    if (!skipHistory) {
      const rowsResults = result.results.filter((r) => r.kind === 'rows');
      const rowCount = rowsResults.length
        ? rowsResults[rowsResults.length - 1].rowCount
        : result.results.reduce((sum, r) => sum + (Number(r.affectedRows) || 0), 0);
      try {
        store.addHistory({
          connectionId: connectionId || '',
          connectionName: record ? record.name : '未知连接',
          database: result.database || '',
          sql: sql.length > 50000 ? sql.slice(0, 50000) + '\n-- ...（已截断）' : sql,
          status: result.ok ? 'success' : 'error',
          durationMs: result.durationMs,
          rowCount,
          error: result.error ? result.error.sqlMessage || result.error.message : '',
          executedAt: result.startedAt || Date.now(),
        });
      } catch (_) {
        /* 历史记录失败不影响查询结果 */
      }
    }
    return result;
  });

  register('query:cancel', async (connectionId) => db.cancel(connectionId));

  // ---------- 历史 ----------
  register('history:list', async () => store.listHistory());
  register('history:delete', async (id) => store.deleteHistory(id));
  register('history:clear', async () => {
    store.clearHistory();
    return true;
  });

  // ---------- SQL 片段 ----------
  register('snippets:list', async () => store.listSnippets());
  register('snippets:save', async (input) => store.saveSnippet(input || {}));
  register('snippets:delete', async (id) => store.deleteSnippet(id));

  // ---------- 设置 ----------
  register('settings:get', async () => store.getSettings());
  register('settings:update', async (patch) => store.updateSettings(patch || {}));

  // ---------- 导出 ----------
  register('export:save', async (payload) => {
    const format = String((payload && payload.format) || 'csv').toLowerCase();
    const extMap = { csv: 'csv', xlsx: 'xlsx', json: 'json', sql: 'sql', md: 'md', markdown: 'md' };
    const ext = extMap[format];
    if (!ext) throw new Error('不支持的导出格式。');
    const filtersMap = {
      csv: [{ name: 'CSV 文件', extensions: ['csv'] }],
      xlsx: [{ name: 'Excel 工作簿', extensions: ['xlsx'] }],
      json: [{ name: 'JSON 文件', extensions: ['json'] }],
      sql: [{ name: 'SQL 脚本', extensions: ['sql'] }],
      md: [{ name: 'Markdown 文件', extensions: ['md'] }],
    };
    const rawName = String((payload && payload.defaultName) || `pinesql-export-${timestampName()}`).replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80);
    const baseName = rawName.toLowerCase().endsWith(`.${ext}`) ? rawName : `${rawName}.${ext}`;
    const defaultDir = (() => {
      try {
        return app.getPath('documents');
      } catch (_) {
        return dataDir;
      }
    })();

    const result = await dialog.showSaveDialog(mainWindow, {
      title: '导出查询结果',
      defaultPath: path.join(defaultDir, baseName),
      filters: filtersMap[ext === 'md' ? 'md' : format],
      properties: ['createDirectory', 'showOverwriteConfirmation'],
    });
    if (result.canceled || !result.filePath) return { canceled: true };

    let filePath = result.filePath;
    if (!filePath.toLowerCase().endsWith(`.${ext}`)) filePath += `.${ext}`;
    const stats = await exportResult({
      format: format === 'markdown' ? 'md' : format,
      columns: Array.isArray(payload.columns) ? payload.columns : [],
      rows: Array.isArray(payload.rows) ? payload.rows : [],
      filePath,
      tableName: payload.tableName || '',
    });
    return { canceled: false, path: filePath, ...stats };
  });

  // ---------- 剪贴板 ----------
  register('clipboard:writeText', async (text) => {
    clipboard.writeText(String(text == null ? '' : text));
    return true;
  });
}

function createWindow() {
  const iconPath = path.join(__dirname, '../../build/icon.ico');
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    show: false,
    backgroundColor: TITLEBAR_BG,
    title: 'PineSQL',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: TITLEBAR_BG,
      symbolColor: '#e8efe9',
      height: 40,
    },
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) event.preventDefault();
  });

  // 拦截会关闭窗口或新建窗口的快捷键，转发给渲染进程处理标签页
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.control && !input.alt && !input.meta && !input.shift) {
      const key = String(input.key || '').toLowerCase();
      if (['w', 'n', 't'].includes(key)) {
        event.preventDefault();
        mainWindow.webContents.send('app:shortcut', key);
      }
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
}

if (gotLock) {
  app.whenReady().then(() => {
    dataDir = process.env.PINESQL_DATA_DIR || app.getPath('userData');
    fs.mkdirSync(dataDir, { recursive: true });
    dataFile = path.join(dataDir, 'pinesql-data.json');

    store = new Store({
      filePath: dataFile,
      encrypt: encryptText,
      decrypt: decryptText,
    });
    db = new DbManager({
      onChange: (info) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('db:status', info);
        }
      },
    });

    Menu.setApplicationMenu(null);
    registerIpc();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('before-quit', () => {
    if (db) db.disconnectAll().catch(() => {});
  });

  app.on('window-all-closed', () => {
    if (db) db.disconnectAll().catch(() => {});
    if (process.platform !== 'darwin') app.quit();
  });
}
