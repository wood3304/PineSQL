'use strict';

const mysql = require('mysql2/promise');
const { splitStatements } = require('../shared/sql-utils');

const TYPE_LABELS = {
  0: 'DECIMAL', 1: 'TINYINT', 2: 'SMALLINT', 3: 'INT', 4: 'FLOAT', 5: 'DOUBLE', 6: 'NULL',
  7: 'TIMESTAMP', 8: 'BIGINT', 9: 'MEDIUMINT', 10: 'DATE', 11: 'TIME', 12: 'DATETIME', 13: 'YEAR',
  14: 'DATE', 15: 'VARCHAR', 16: 'BIT', 245: 'JSON', 246: 'DECIMAL', 247: 'ENUM', 248: 'SET',
  249: 'TINYBLOB', 250: 'MEDIUMBLOB', 251: 'LONGBLOB', 252: 'BLOB', 253: 'VARCHAR', 254: 'CHAR', 255: 'GEOMETRY',
};

const SYSTEM_DATABASES = new Set(['information_schema', 'mysql', 'performance_schema', 'sys']);

const ERROR_HINTS = {
  ER_ACCESS_DENIED_ERROR: '用户名或密码不正确，或该用户不允许从当前主机登录。请检查凭据后重试。',
  ER_ACCESS_DENIED_NO_PASSWORD_ERROR: '该用户需要密码才能登录，请填写密码。',
  ER_DBACCESS_DENIED_ERROR: '当前用户没有访问该数据库的权限。',
  ER_BAD_DB_ERROR: '指定的数据库不存在，请检查数据库名称。',
  ECONNREFUSED: '无法连接到 MySQL 服务。请确认主机、端口正确，且 MySQL 服务已启动并允许远程连接。',
  ETIMEDOUT: '连接超时。请检查网络、防火墙或安全组设置，以及主机地址是否可达。',
  ENOTFOUND: '无法解析主机名，请检查主机地址是否填写正确。',
  EHOSTUNREACH: '目标主机不可达，请检查网络连接。',
  ER_NO_SUCH_TABLE: '表不存在，请确认当前数据库和表名是否正确。',
  ER_BAD_FIELD_ERROR: '字段名不存在，请检查列名拼写或表别名。',
  ER_PARSE_ERROR: 'SQL 语法有误，请检查语句写法。',
  ER_DUP_ENTRY: '违反唯一性约束，存在重复的数据。',
  ER_LOCK_WAIT_TIMEOUT: '等待锁超时，可能有其他事务正在占用相关数据。',
  ER_LOCK_DEADLOCK: '检测到死锁，事务已回滚，请重试。',
  ER_SPECIFIC_ACCESS_DENIED_ERROR: '当前用户权限不足，无法执行该操作。',
  ER_TABLEACCESS_DENIED_ERROR: '当前用户没有访问该表的权限。',
  ER_CANT_EXECUTE_IN_READ_ONLY_TRANSACTION: '当前处于只读事务中，无法执行写操作。',
  PROTOCOL_CONNECTION_LOST: '与 MySQL 的连接已断开，请重新连接后重试。',
  ECONNRESET: '与 MySQL 的连接被重置，请重新连接后重试。',
  ER_CLIENT_INTERACTION_TIMEOUT: '连接空闲超时，请重新连接后重试。',
  ER_QUERY_INTERRUPTED: '查询被中断。',
};

function normalizeError(err, fallbackCode) {
  const raw = err || {};
  const code = raw.code || (raw.errno ? `ERR_${raw.errno}` : fallbackCode || 'UNKNOWN_ERROR');
  const sqlMessage = raw.sqlMessage || raw.message || String(raw);
  let hint = ERROR_HINTS[code];
  if (!hint) {
    if (/access denied/i.test(sqlMessage)) hint = ERROR_HINTS.ER_ACCESS_DENIED_ERROR;
    else if (/connect ECONNREFUSED/i.test(sqlMessage)) hint = ERROR_HINTS.ECONNREFUSED;
    else if (/timeout/i.test(sqlMessage)) hint = ERROR_HINTS.ETIMEDOUT;
    else if (/self[- ]signed certificate|SSL|TLS/i.test(sqlMessage) && /certificate|ssl|tls/i.test(sqlMessage)) {
      hint = 'SSL/TLS 握手失败，请检查 MySQL 服务端的 SSL 配置，或关闭 SSL 开关后重试。';
    }
  }
  return {
    code,
    errno: raw.errno || null,
    sqlState: raw.sqlState || null,
    sqlMessage,
    message: sqlMessage,
    hint: hint || '',
  };
}

function buildConfig(profile, password, databaseOverride) {
  const database = databaseOverride !== undefined ? databaseOverride : profile.database || '';
  const cfg = {
    host: profile.host || '127.0.0.1',
    port: Number(profile.port) || 3306,
    user: profile.user || 'root',
    password: password || '',
    connectTimeout: 10000,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: true,
    decimalNumbers: false,
    jsonStrings: true,
    multipleStatements: false,
    // MySQL 8 默认使用 caching_sha2_password，在未启用 TLS 时需要获取服务端公钥完成认证
    allowPublicKeyRetrieval: true,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10000,
  };
  if (database) cfg.database = database;
  if (profile.ssl) cfg.ssl = { rejectUnauthorized: false };
  return cfg;
}

function escapeId(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

function typeNameOf(code) {
  return TYPE_LABELS[code] || 'UNKNOWN';
}

function serializeValue(value) {
  if (value === null || value === undefined) return null;
  if (Buffer.isBuffer(value)) {
    const maxBytes = 512;
    if (value.length <= maxBytes) return '0x' + value.toString('hex').toUpperCase();
    return '0x' + value.subarray(0, maxBytes).toString('hex').toUpperCase() + `… (共 ${value.length} 字节)`;
  }
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }
  return value;
}

function isResultSetFields(fields) {
  return Array.isArray(fields) && fields.length > 0 && fields[0] && typeof fields[0] === 'object' && !Array.isArray(fields[0]);
}

function buildColumnMeta(fields) {
  return fields.map((f) => ({
    name: f.name,
    type: typeNameOf(f.columnType !== undefined ? f.columnType : f.type),
    table: f.table || '',
    orgTable: f.orgTable || '',
  }));
}

function buildRowsResult(rows, fields, statement, durationMs, maxRows) {
  const columns = buildColumnMeta(fields);
  const safeRows = Array.isArray(rows) ? rows : [];
  const normalized = safeRows.map((row) => {
    if (Array.isArray(row)) return row.map(serializeValue);
    if (row && typeof row === 'object') return columns.map((c) => serializeValue(row[c.name]));
    return [serializeValue(row)];
  });
  return {
    kind: 'rows',
    columns,
    rows: normalized,
    rowCount: normalized.length,
    truncated: normalized.length > maxRows,
    displayLimit: Math.min(normalized.length, maxRows),
    durationMs: Math.round(durationMs),
    statement,
  };
}

function buildOkResult(header, statement, durationMs) {
  return {
    kind: 'ok',
    affectedRows: Number(header && header.affectedRows) || 0,
    insertId: header && header.insertId !== undefined ? String(header.insertId) : '0',
    info: (header && header.info) || '',
    warningStatus: header && header.warningStatus ? Number(header.warningStatus) : 0,
    durationMs: Math.round(durationMs),
    statement,
  };
}

class DbManager {
  constructor({ onChange } = {}) {
    this.sessions = new Map();
    this.onChange = typeof onChange === 'function' ? onChange : () => {};
  }

  _emitStatus(info) {
    try {
      this.onChange(info);
    } catch (_) {
      /* ignore */
    }
  }

  async _createSession(profile, password, databaseOverride) {
    const dbName = databaseOverride !== undefined ? databaseOverride : profile.database || '';
    const conn = await mysql.createConnection(buildConfig(profile, password, dbName));
    // 防止连接空闲断开时触发未捕获的 error 事件
    const session = {
      id: profile.id,
      profile: { ...profile },
      password: password || '',
      conn,
      alive: true,
      running: false,
      cancelRequested: false,
      closing: false,
      info: null,
    };
    conn.on('error', (err) => {
      if (session.closing) return;
      if (session.conn === conn) {
        session.alive = false;
        session.lastError = normalizeError(err, 'CONNECTION_LOST');
        this._emitStatus({ id: session.id, connected: false, reason: session.lastError });
      }
    });
    const [rows] = await conn.query('SELECT VERSION() AS version, DATABASE() AS db, CONNECTION_ID() AS cid, @@lower_case_table_names AS lctn');
    const row = rows && rows[0] ? rows[0] : {};
    session.info = {
      id: profile.id,
      name: profile.name || `${profile.host}:${profile.port}`,
      host: profile.host,
      port: Number(profile.port) || 3306,
      user: profile.user,
      ssl: Boolean(profile.ssl),
      version: row.version || '',
      currentDatabase: row.db || null,
      connectionId: row.cid,
      lowerCaseTableNames: Number(row.lctn) || 0,
      connected: true,
    };
    return session;
  }

  async _safeClose(session) {
    if (!session) return;
    session.closing = true;
    session.alive = false;
    try {
      session.conn.destroy();
    } catch (_) {
      /* ignore */
    }
    this.sessions.delete(session.id);
  }

  async testConnection(profile, password) {
    const t0 = Date.now();
    let conn;
    try {
      conn = await mysql.createConnection(buildConfig(profile, password));
      conn.on('error', () => {});
      const [rows] = await conn.query('SELECT VERSION() AS version, DATABASE() AS db');
      return {
        ok: true,
        version: rows && rows[0] ? rows[0].version : '',
        database: rows && rows[0] ? rows[0].db || null : null,
        latencyMs: Date.now() - t0,
      };
    } catch (err) {
      return {
        ok: false,
        error: normalizeError(err, 'CONNECT_FAILED'),
        latencyMs: Date.now() - t0,
      };
    } finally {
      if (conn) {
        try {
          conn.destroy();
        } catch (_) {
          /* ignore */
        }
      }
    }
  }

  async connect(profile, password) {
    const old = this.sessions.get(profile.id);
    if (old) await this._safeClose(old);
    try {
      const session = await this._createSession(profile, password);
      this.sessions.set(profile.id, session);
      this._emitStatus({ ...session.info });
      return { ...session.info };
    } catch (err) {
      throw normalizeError(err, 'CONNECT_FAILED');
    }
  }

  async disconnect(id) {
    const session = this.sessions.get(id);
    await this._safeClose(session);
    this._emitStatus({ id, connected: false, manual: true });
    return true;
  }

  async disconnectAll() {
    const ids = Array.from(this.sessions.keys());
    for (const id of ids) await this.disconnect(id);
  }

  isConnected(id) {
    const s = this.sessions.get(id);
    return Boolean(s && s.alive && !s.closing);
  }

  getInfo(id) {
    const s = this.sessions.get(id);
    if (!s || !s.alive) return null;
    return { ...s.info };
  }

  listConnected() {
    const out = [];
    for (const s of this.sessions.values()) {
      if (s.alive) out.push({ ...s.info });
    }
    return out;
  }

  async _ensureAlive(session) {
    if (session.alive && session.conn && !session.closing) return true;
    // 连接意外断开或取消后，尝试用原凭据恢复会话
    const prevDb = session.info && session.info.currentDatabase;
    try {
      const fresh = await this._createSession(session.profile, session.password, prevDb || undefined);
      const oldConn = session.conn;
      session.conn = fresh.conn;
      session.alive = true;
      session.closing = false;
      session.cancelRequested = false;
      session.lastError = null;
      session.info = { ...fresh.info, currentDatabase: fresh.info.currentDatabase || prevDb || null };
      // 让旧连接的 error 回调失效
      session.conn.on('error', (err) => {
        if (session.closing) return;
        if (session.conn === fresh.conn) {
          session.alive = false;
          session.lastError = normalizeError(err, 'CONNECTION_LOST');
          this._emitStatus({ id: session.id, connected: false, reason: session.lastError });
        }
      });
      try {
        if (oldConn) oldConn.destroy();
      } catch (_) {
        /* ignore */
      }
      this._emitStatus({ ...session.info, recovered: true });
      return true;
    } catch (err) {
      session.lastError = normalizeError(err, 'CONNECTION_LOST');
      session.alive = false;
      return false;
    }
  }

  async _refreshDatabase(session) {
    try {
      const [rows] = await session.conn.query('SELECT DATABASE() AS db');
      const db = rows && rows[0] ? rows[0].db : null;
      if (session.info) session.info.currentDatabase = db || null;
    } catch (_) {
      /* ignore */
    }
  }

  async useDatabase(id, database) {
    const session = this.sessions.get(id);
    if (!session || !session.alive) {
      const err = new Error('连接已断开，请重新连接后再试。');
      err.code = 'NOT_CONNECTED';
      err.hint = '请先重新连接数据库。';
      throw err;
    }
    if (session.running) {
      const err = new Error('当前连接正在执行查询，请稍后再切换数据库。');
      err.code = 'BUSY';
      throw err;
    }
    try {
      if (database) await session.conn.query(`USE ${escapeId(database)}`);
      await this._refreshDatabase(session);
      this._emitStatus({ ...session.info });
      return { ...session.info };
    } catch (err) {
      throw normalizeError(err, 'USE_DATABASE_FAILED');
    }
  }

  async cancel(id) {
    const session = this.sessions.get(id);
    if (!session || !session.alive || !session.running) return false;
    session.cancelRequested = true;
    // 优先使用 KILL QUERY：只中断当前语句，连接与会话状态（当前数据库、临时表等）得以保留
    const threadId = Number(session.info && session.info.connectionId);
    let killed = false;
    if (threadId > 0) {
      let killer = null;
      try {
        killer = await mysql.createConnection(buildConfig(session.profile, session.password, ''));
        killer.on('error', () => {});
        await killer.query(`KILL QUERY ${threadId}`);
        killed = true;
      } catch (_) {
        killed = false;
      } finally {
        if (killer) {
          try {
            killer.destroy();
          } catch (_) {
            /* ignore */
          }
        }
      }
    }
    if (!killed) {
      // 无法发送 KILL QUERY（例如权限不足或网络异常）时，退回到销毁底层连接，随后自动重连
      try {
        session.conn.destroy();
      } catch (_) {
        /* ignore */
      }
      session.alive = false;
    }
    return true;
  }

  /**
   * 执行一段 SQL（可包含多条语句）。SQL 错误不会抛出，而是放在返回值中，便于保留部分结果。
   */
  async execute(id, rawSql, options = {}) {
    const maxRows = Math.min(50000, Math.max(1, Number(options.maxRows) || 2000));
    const startedAt = Date.now();
    const t0 = process.hrtime.bigint();
    const elapsed = () => Number(process.hrtime.bigint() - t0) / 1e6;

    const session = this.sessions.get(id);
    if (!session) {
      const error = {
        code: 'NOT_CONNECTED',
        errno: null,
        sqlState: null,
        sqlMessage: '当前没有可用的数据库连接。',
        message: '当前没有可用的数据库连接。',
        hint: '请在工具栏选择一个已连接的数据库，或先建立连接。',
      };
      return { ok: false, results: [], error, durationMs: 0, database: null, serverVersion: '', connectionAlive: false };
    }

    if (session.running) {
      return {
        ok: false,
        results: [],
        error: {
          code: 'BUSY',
          errno: null,
          sqlState: null,
          sqlMessage: '当前连接正在执行上一条查询，请等待完成或取消后再试。',
          message: '当前连接正在执行上一条查询，请等待完成或取消后再试。',
          hint: '',
        },
        durationMs: 0,
        database: session.info ? session.info.currentDatabase : null,
        serverVersion: session.info ? session.info.version : '',
        connectionAlive: session.alive,
      };
    }

    const statements = splitStatements(rawSql);
    if (statements.length === 0) {
      return {
        ok: false,
        results: [],
        error: {
          code: 'EMPTY_QUERY',
          errno: null,
          sqlState: null,
          sqlMessage: '没有可执行的 SQL 语句。',
          message: '没有可执行的 SQL 语句。',
          hint: '请输入 SQL，或先选中要执行的部分。',
        },
        durationMs: 0,
        database: session.info ? session.info.currentDatabase : null,
        serverVersion: session.info ? session.info.version : '',
        connectionAlive: session.alive,
      };
    }

    const alive = await this._ensureAlive(session);
    if (!alive) {
      const reason = session.lastError || normalizeError({ code: 'PROTOCOL_CONNECTION_LOST' }, 'CONNECTION_LOST');
      return {
        ok: false,
        results: [],
        error: {
          ...reason,
          hint: reason.hint || '与 MySQL 的连接已断开，请重新连接后重试。',
        },
        durationMs: elapsed(),
        database: null,
        serverVersion: '',
        connectionAlive: false,
      };
    }

    session.running = true;
    session.cancelRequested = false;
    const results = [];
    let failure = null;
    let currentStatement = '';

    try {
      for (const statement of statements) {
        currentStatement = statement;
        const s0 = process.hrtime.bigint();
        const [rows, fields] = await session.conn.query({ sql: statement, rowsAsArray: true });
        const dur = Number(process.hrtime.bigint() - s0) / 1e6;
        if (session.cancelRequested) {
          const cancelErr = new Error('Query cancelled by user');
          cancelErr.code = 'QUERY_CANCELLED';
          throw cancelErr;
        }

        if (isResultSetFields(fields)) {
          results.push(buildRowsResult(rows, fields, statement, dur, maxRows));
        } else if (Array.isArray(fields) && fields.length > 0 && Array.isArray(fields[0])) {
          // CALL 存储过程可能返回多个结果集
          for (let i = 0; i < fields.length; i++) {
            if (isResultSetFields(fields[i])) {
              results.push(buildRowsResult(rows[i], fields[i], statement, dur, maxRows));
            } else if (rows[i] && typeof rows[i] === 'object' && !Array.isArray(rows[i])) {
              results.push(buildOkResult(rows[i], statement, dur));
            }
          }
          if (results.length === 0) results.push(buildOkResult({}, statement, dur));
        } else {
          results.push(buildOkResult(rows, statement, dur));
        }
      }
    } catch (err) {
      if (session.cancelRequested) {
        failure = {
          code: 'QUERY_CANCELLED',
          errno: null,
          sqlState: null,
          sqlMessage: '查询已取消。',
          message: '查询已取消。',
          hint: '已停止当前查询，连接仍然可用，可以继续执行其他 SQL。',
        };
      } else {
        failure = normalizeError(err, 'QUERY_FAILED');
        if (['PROTOCOL_CONNECTION_LOST', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE'].includes(failure.code) || /connection is in closed state/i.test(failure.sqlMessage)) {
          failure.code = failure.code || 'PROTOCOL_CONNECTION_LOST';
          failure.hint = failure.hint || '与 MySQL 的连接已断开，将在下次执行时尝试自动重连。';
          session.alive = false;
          this._emitStatus({ id, connected: false, reason: failure });
        }
      }
      if (failure && !failure.statement) failure.statement = currentStatement;
    } finally {
      session.running = false;
      const wasCancelled = session.cancelRequested;
      session.cancelRequested = false;
      if (wasCancelled) {
        // 取消查询会销毁底层连接，这里自动重建会话
        await this._ensureAlive(session).catch(() => false);
      }
      if (!failure) await this._refreshDatabase(session);
    }

    const info = session.info || {};
    return {
      ok: !failure,
      results,
      error: failure,
      durationMs: Math.round(elapsed()),
      startedAt,
      database: info.currentDatabase || null,
      serverVersion: info.version || '',
      connectionAlive: Boolean(session.alive),
      statementCount: statements.length,
    };
  }

  // ---------- 元数据（使用一次性连接，不干扰正在执行的查询） ----------

  async _withConnection(profile, password, fn) {
    let conn;
    try {
      conn = await mysql.createConnection(buildConfig(profile, password));
      conn.on('error', () => {});
      return await fn(conn);
    } catch (err) {
      throw normalizeError(err, 'METADATA_FAILED');
    } finally {
      if (conn) {
        try {
          conn.destroy();
        } catch (_) {
          /* ignore */
        }
      }
    }
  }

  async listDatabases(profile, password) {
    return this._withConnection(profile, password, async (conn) => {
      const [rows] = await conn.query(
        'SELECT SCHEMA_NAME AS name, DEFAULT_CHARACTER_SET_NAME AS charset, DEFAULT_COLLATION_NAME AS collation FROM information_schema.SCHEMATA ORDER BY SCHEMA_NAME'
      );
      return rows
        .map((r) => ({
          name: r.name,
          system: SYSTEM_DATABASES.has(String(r.name).toLowerCase()),
          charset: r.charset || '',
          collation: r.collation || '',
        }))
        .sort((a, b) => {
          if (a.system !== b.system) return a.system ? 1 : -1;
          return a.name.localeCompare(b.name);
        });
    });
  }

  async listTables(profile, password, database) {
    return this._withConnection(profile, password, async (conn) => {
      const [rows] = await conn.query(
        `SELECT TABLE_NAME AS name, TABLE_TYPE AS type, ENGINE AS engine, TABLE_ROWS AS rowEstimate,
                TABLE_COMMENT AS comment, DATA_LENGTH AS dataLength, INDEX_LENGTH AS indexLength,
                TABLE_COLLATION AS collation, CREATE_TIME AS createdAt, UPDATE_TIME AS updatedAt
         FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? ORDER BY TABLE_TYPE, TABLE_NAME`,
        [database]
      );
      return rows.map((r) => ({
        name: r.name,
        type: r.type === 'VIEW' ? 'view' : 'table',
        engine: r.engine || '',
        rowEstimate: Number(r.rowEstimate) || 0,
        comment: r.comment || '',
        sizeBytes: (Number(r.dataLength) || 0) + (Number(r.indexLength) || 0),
        collation: r.collation || '',
        createdAt: r.createdAt || null,
        updatedAt: r.updatedAt || null,
      }));
    });
  }

  async getColumns(profile, password, database, table) {
    return this._withConnection(profile, password, async (conn) => {
      const [rows] = await conn.query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, DATA_TYPE AS dataType, IS_NULLABLE AS nullable,
                COLUMN_KEY AS \`key\`, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra, COLUMN_COMMENT AS comment,
                CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation, GENERATION_EXPRESSION AS generationExpression
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [database, table]
      );
      return rows.map((r) => ({
        name: r.name,
        type: r.type,
        dataType: r.dataType,
        nullable: r.nullable === 'YES',
        key: r.key || '',
        defaultValue: r.defaultValue === undefined ? null : r.defaultValue,
        extra: r.extra || '',
        comment: r.comment || '',
        charset: r.charset || '',
        collation: r.collation || '',
        generationExpression: r.generationExpression || '',
      }));
    });
  }

  async getStructure(profile, password, database, table) {
    return this._withConnection(profile, password, async (conn) => {
      const [[tableInfo]] = await conn.query(
        `SELECT TABLE_NAME AS name, TABLE_TYPE AS type, ENGINE AS engine, TABLE_ROWS AS rowEstimate,
                TABLE_COMMENT AS comment, DATA_LENGTH AS dataLength, INDEX_LENGTH AS indexLength,
                TABLE_COLLATION AS collation, CREATE_TIME AS createdAt, UPDATE_TIME AS updatedAt
         FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
        [database, table]
      );
      if (!tableInfo) {
        const e = new Error(`表 "${table}" 不存在或无权访问。`);
        e.code = 'ER_NO_SUCH_TABLE';
        throw e;
      }

      const [columns] = await conn.query(
        `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, DATA_TYPE AS dataType, IS_NULLABLE AS nullable,
                COLUMN_KEY AS \`key\`, COLUMN_DEFAULT AS defaultValue, EXTRA AS extra, COLUMN_COMMENT AS comment,
                CHARACTER_SET_NAME AS charset, COLLATION_NAME AS collation, GENERATION_EXPRESSION AS generationExpression
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION`,
        [database, table]
      );
      const ddlRows = tableInfo.type === 'VIEW'
        ? (await conn.query(`SHOW CREATE VIEW ${escapeId(database)}.${escapeId(table)}`))[0]
        : (await conn.query(`SHOW CREATE TABLE ${escapeId(database)}.${escapeId(table)}`))[0];
      let ddl = '';
      if (ddlRows && ddlRows[0]) {
        const first = ddlRows[0];
        ddl = first['Create Table'] || first['Create View'] || Object.values(first).find((v) => typeof v === 'string' && /^CREATE/i.test(v)) || '';
      }

      let indexes = [];
      try {
        const [idxRows] = await conn.query(`SHOW INDEX FROM ${escapeId(database)}.${escapeId(table)}`);
        const byName = new Map();
        for (const r of idxRows) {
          const keyName = r.Key_name;
          if (!byName.has(keyName)) {
            byName.set(keyName, {
              name: keyName,
              primary: keyName === 'PRIMARY',
              unique: Number(r.Non_unique) === 0,
              type: r.Index_type || '',
              cardinality: 0,
              columns: [],
            });
          }
          const idx = byName.get(keyName);
          idx.cardinality = Math.max(idx.cardinality, Number(r.Cardinality) || 0);
          idx.columns.push({
            seq: Number(r.Seq_in_index) || idx.columns.length + 1,
            column: r.Column_name || (r.Expression ? `(${r.Expression})` : ''),
            subPart: r.Sub_part === undefined ? null : r.Sub_part,
            collation: r.Collation || 'A',
          });
        }
        indexes = Array.from(byName.values()).map((idx) => ({
          ...idx,
          columns: idx.columns.sort((a, b) => a.seq - b.seq),
        }));
        indexes.sort((a, b) => Number(b.primary) - Number(a.primary) || a.name.localeCompare(b.name));
      } catch (_) {
        indexes = [];
      }

      return {
        table: {
          name: tableInfo.name,
          type: tableInfo.type === 'VIEW' ? 'view' : 'table',
          engine: tableInfo.engine || '',
          rowEstimate: Number(tableInfo.rowEstimate) || 0,
          comment: tableInfo.comment || '',
          sizeBytes: (Number(tableInfo.dataLength) || 0) + (Number(tableInfo.indexLength) || 0),
          collation: tableInfo.collation || '',
          createdAt: tableInfo.createdAt || null,
          updatedAt: tableInfo.updatedAt || null,
        },
        columns: columns.map((r) => ({
          name: r.name,
          type: r.type,
          dataType: r.dataType,
          nullable: r.nullable === 'YES',
          key: r.key || '',
          defaultValue: r.defaultValue === undefined ? null : r.defaultValue,
          extra: r.extra || '',
          comment: r.comment || '',
          charset: r.charset || '',
          collation: r.collation || '',
          generationExpression: r.generationExpression || '',
        })),
        indexes,
        ddl,
        database,
      };
    });
  }

  async getSchema(profile, password, database) {
    return this._withConnection(profile, password, async (conn) => {
      const [tableRows] = await conn.query(
        `SELECT TABLE_NAME AS name, TABLE_TYPE AS type FROM information_schema.TABLES
         WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME`,
        [database]
      );
      const [colRows] = await conn.query(
        `SELECT TABLE_NAME AS tableName, COLUMN_NAME AS name, COLUMN_TYPE AS type, COLUMN_KEY AS \`key\`
         FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`,
        [database]
      );
      const map = new Map();
      for (const t of tableRows) {
        map.set(t.name, { name: t.name, type: t.type === 'VIEW' ? 'view' : 'table', columns: [] });
      }
      for (const c of colRows) {
        if (!map.has(c.tableName)) map.set(c.tableName, { name: c.tableName, type: 'table', columns: [] });
        map.get(c.tableName).columns.push({ name: c.name, type: c.type, key: c.key || '' });
      }
      return { database, tables: Array.from(map.values()) };
    });
  }
}

module.exports = {
  DbManager,
  normalizeError,
  buildConfig,
  escapeId,
  SYSTEM_DATABASES,
  serializeValue,
};
