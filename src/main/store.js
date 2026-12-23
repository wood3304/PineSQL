'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DEFAULT_SETTINGS = {
  theme: 'light', // light | dark | system
  editorFontSize: 14,
  editorWordWrap: false,
  maxRows: 2000,
  showSystemDbs: false,
  confirmDangerous: true,
};

const DEFAULT_DATA = {
  version: 1,
  connections: [],
  history: [],
  snippets: [],
  settings: { ...DEFAULT_SETTINGS },
};

const HISTORY_LIMIT = 300;

/**
 * 本地 JSON 数据仓库。不直接依赖 Electron，方便在主进程之外做单元测试。
 */
class Store {
  constructor({ filePath, encrypt, decrypt }) {
    this.filePath = filePath;
    this.encryptFn = typeof encrypt === 'function' ? encrypt : null;
    this.decryptFn = typeof decrypt === 'function' ? decrypt : null;
    this.data = this._load();
  }

  _defaults() {
    return JSON.parse(JSON.stringify(DEFAULT_DATA));
  }

  _load() {
    try {
      if (!fs.existsSync(this.filePath)) return this._defaults();
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      return this._normalize(parsed);
    } catch (err) {
      // 数据文件损坏时备份并回到默认值，避免应用无法启动
      try {
        const backup = `${this.filePath}.corrupt-${Date.now()}`;
        if (fs.existsSync(this.filePath)) fs.copyFileSync(this.filePath, backup);
      } catch (_) {
        /* ignore */
      }
      return this._defaults();
    }
  }

  _normalize(parsed) {
    const base = this._defaults();
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      version: 1,
      connections: Array.isArray(parsed.connections) ? parsed.connections : [],
      history: Array.isArray(parsed.history) ? parsed.history.slice(0, HISTORY_LIMIT) : [],
      snippets: Array.isArray(parsed.snippets) ? parsed.snippets : [],
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings && typeof parsed.settings === 'object' ? parsed.settings : {}) },
    };
  }

  save() {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.filePath);
  }

  update(mutator) {
    const result = mutator(this.data);
    this.save();
    return result;
  }

  // ---------- 加密辅助 ----------
  encryptSecret(plain) {
    const value = String(plain == null ? '' : plain);
    if (!value) return { secret: '', secretType: 'none' };
    if (this.encryptFn) {
      try {
        const encrypted = this.encryptFn(value);
        if (encrypted) return { secret: encrypted, secretType: 'safe' };
      } catch (_) {
        /* 回退到明文存储标记，保证可用性 */
      }
    }
    return { secret: Buffer.from(value, 'utf8').toString('base64'), secretType: 'plain' };
  }

  decryptSecret(record) {
    if (!record || !record.secret) return '';
    try {
      if (record.secretType === 'safe' && this.decryptFn) {
        return this.decryptFn(record.secret);
      }
      if (record.secretType === 'plain') {
        return Buffer.from(record.secret, 'base64').toString('utf8');
      }
      return '';
    } catch (_) {
      return '';
    }
  }

  // ---------- 连接配置 ----------
  listConnections() {
    return this.data.connections.map((c) => ({ ...c }));
  }

  getConnection(id) {
    const found = this.data.connections.find((c) => c.id === id);
    return found ? { ...found } : null;
  }

  /**
   * input.password === undefined 时保留原密码；password === '' 且 clearPassword 为 true 时清空。
   */
  saveConnection(input) {
    const now = Date.now();
    const existingIndex = this.data.connections.findIndex((c) => c.id === input.id);
    const existing = existingIndex >= 0 ? this.data.connections[existingIndex] : null;
    const id = existing ? existing.id : input.id || `conn_${now.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

    const record = {
      id,
      name: String(input.name || '').trim() || `${input.host || '127.0.0.1'}:${input.port || 3306}`,
      host: String(input.host || '127.0.0.1').trim(),
      port: Number(input.port) || 3306,
      user: String(input.user || 'root').trim(),
      database: String(input.database || '').trim(),
      ssl: Boolean(input.ssl),
      color: String(input.color || 'emerald'),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      secret: existing ? existing.secret : '',
      secretType: existing ? existing.secretType : 'none',
    };

    if (typeof input.password === 'string' && input.password.length > 0) {
      const enc = this.encryptSecret(input.password);
      record.secret = enc.secret;
      record.secretType = enc.secretType;
    } else if (input.clearPassword) {
      record.secret = '';
      record.secretType = 'none';
    }

    if (existingIndex >= 0) this.data.connections[existingIndex] = record;
    else this.data.connections.push(record);
    this.save();
    return { ...record };
  }

  deleteConnection(id) {
    const before = this.data.connections.length;
    this.data.connections = this.data.connections.filter((c) => c.id !== id);
    // 历史记录保留（保存连接名快照），便于回溯
    this.save();
    return this.data.connections.length !== before;
  }

  getConnectionPassword(record) {
    return record ? this.decryptSecret(record) : '';
  }

  // ---------- 查询历史 ----------
  addHistory(entry) {
    const item = {
      id: `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      connectionId: entry.connectionId || '',
      connectionName: entry.connectionName || '',
      database: entry.database || '',
      sql: String(entry.sql || ''),
      status: entry.status === 'success' ? 'success' : 'error',
      durationMs: Number(entry.durationMs) || 0,
      rowCount: Number(entry.rowCount) || 0,
      error: entry.error ? String(entry.error).slice(0, 500) : '',
      executedAt: entry.executedAt || Date.now(),
    };
    this.data.history.unshift(item);
    if (this.data.history.length > HISTORY_LIMIT) this.data.history.length = HISTORY_LIMIT;
    this.save();
    return item;
  }

  listHistory() {
    return this.data.history.map((h) => ({ ...h }));
  }

  deleteHistory(id) {
    const before = this.data.history.length;
    this.data.history = this.data.history.filter((h) => h.id !== id);
    this.save();
    return this.data.history.length !== before;
  }

  clearHistory() {
    this.data.history = [];
    this.save();
  }

  // ---------- 保存的 SQL 片段 ----------
  listSnippets() {
    return this.data.snippets.map((s) => ({ ...s }));
  }

  saveSnippet(input) {
    const now = Date.now();
    const idx = this.data.snippets.findIndex((s) => s.id === input.id);
    const existing = idx >= 0 ? this.data.snippets[idx] : null;
    const record = {
      id: existing ? existing.id : `s_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      name: String(input.name || '').trim() || '未命名片段',
      description: String(input.description || '').trim(),
      sql: String(input.sql || ''),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
    };
    if (idx >= 0) this.data.snippets[idx] = record;
    else this.data.snippets.unshift(record);
    this.save();
    return { ...record };
  }

  deleteSnippet(id) {
    const before = this.data.snippets.length;
    this.data.snippets = this.data.snippets.filter((s) => s.id !== id);
    this.save();
    return this.data.snippets.length !== before;
  }

  // ---------- 设置 ----------
  getSettings() {
    return { ...DEFAULT_SETTINGS, ...this.data.settings };
  }

  updateSettings(patch) {
    const allowed = Object.keys(DEFAULT_SETTINGS);
    const next = { ...this.getSettings() };
    for (const key of allowed) {
      if (patch && Object.prototype.hasOwnProperty.call(patch, key)) next[key] = patch[key];
    }
    // 类型与范围收敛
    next.theme = ['light', 'dark', 'system'].includes(next.theme) ? next.theme : 'light';
    next.editorFontSize = Math.min(24, Math.max(11, Number(next.editorFontSize) || 14));
    next.editorWordWrap = Boolean(next.editorWordWrap);
    next.maxRows = Math.min(20000, Math.max(100, Number(next.maxRows) || 2000));
    next.showSystemDbs = Boolean(next.showSystemDbs);
    next.confirmDangerous = Boolean(next.confirmDangerous);
    this.data.settings = next;
    this.save();
    return { ...next };
  }
}

module.exports = { Store, DEFAULT_SETTINGS, HISTORY_LIMIT };
