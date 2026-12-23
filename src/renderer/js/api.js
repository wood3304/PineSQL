export class ApiError extends Error {
  constructor(err) {
    const raw = err && typeof err === 'object' ? err : { message: String(err || '操作失败') };
    super(raw.message || raw.sqlMessage || '操作失败');
    this.name = 'ApiError';
    this.code = raw.code || 'UNKNOWN';
    this.hint = raw.hint || '';
    this.sqlMessage = raw.sqlMessage || '';
    this.errno = raw.errno || null;
    this.sqlState = raw.sqlState || null;
  }
}

function cleanIpcMessage(message) {
  return String(message || '操作失败')
    .replace(/^Error invoking remote method '[^']+':\s*/i, '')
    .replace(/^Error:\s*/i, '');
}

async function unwrap(promise) {
  let res;
  try {
    res = await promise;
  } catch (err) {
    throw new ApiError({ message: cleanIpcMessage(err && err.message), code: 'IPC_ERROR' });
  }
  if (!res || res.ok !== true) {
    throw new ApiError(res && res.error ? res.error : { message: '操作失败' });
  }
  return res.data;
}

export function describeError(err) {
  if (!err) return { code: 'UNKNOWN', message: '操作失败', hint: '' };
  if (err instanceof ApiError) {
    return { code: err.code, message: err.message, hint: err.hint || '', errno: err.errno, sqlState: err.sqlState };
  }
  return {
    code: err.code || 'UNKNOWN',
    message: cleanIpcMessage(err.message || String(err)),
    hint: err.hint || '',
    errno: err.errno || null,
    sqlState: err.sqlState || null,
  };
}

const raw = () => window.pinesql;

export const api = {
  // 应用
  info: () => unwrap(raw().app.info()),
  setTheme: (theme) => unwrap(raw().app.setTheme(theme)),
  showItemInFolder: (filePath) => unwrap(raw().app.showItemInFolder(filePath)),
  openDataDir: () => unwrap(raw().app.openDataDir()),
  onShortcut: (cb) => raw().app.onShortcut(cb),
  onConnectionStatus: (cb) => raw().app.onConnectionStatus(cb),

  // 连接
  listConnections: () => unwrap(raw().connections.list()),
  saveConnection: (input) => unwrap(raw().connections.save(input)),
  removeConnection: (id) => unwrap(raw().connections.remove(id)),
  duplicateConnection: (id) => unwrap(raw().connections.duplicate(id)),
  testConnection: (input) => unwrap(raw().connections.test(input)),
  connect: (id) => unwrap(raw().connections.connect(id)),
  disconnect: (id) => unwrap(raw().connections.disconnect(id)),
  connectionStatus: () => unwrap(raw().connections.status()),

  // 元数据
  databases: (id) => unwrap(raw().db.databases(id)),
  tables: (id, database) => unwrap(raw().db.tables(id, database)),
  structure: (id, database, table) => unwrap(raw().db.structure(id, database, table)),
  columns: (id, database, table) => unwrap(raw().db.columns(id, database, table)),
  schema: (id, database) => unwrap(raw().db.schema(id, database)),
  useDatabase: (id, database) => unwrap(raw().db.use(id, database)),

  // 查询
  executeQuery: (payload) => unwrap(raw().query.execute(payload)),
  cancelQuery: (connectionId) => unwrap(raw().query.cancel(connectionId)),

  // 历史
  listHistory: () => unwrap(raw().history.list()),
  removeHistory: (id) => unwrap(raw().history.delete(id)),
  clearHistory: () => unwrap(raw().history.clear()),

  // 片段
  listSnippets: () => unwrap(raw().snippets.list()),
  saveSnippet: (input) => unwrap(raw().snippets.save(input)),
  removeSnippet: (id) => unwrap(raw().snippets.remove(id)),

  // 设置
  getSettings: () => unwrap(raw().settings.get()),
  updateSettings: (patch) => unwrap(raw().settings.update(patch)),

  // 导出与剪贴板
  exportResult: (payload) => unwrap(raw().exporter.save(payload)),
  copyText: (text) => unwrap(raw().clipboard.writeText(text)),
};
