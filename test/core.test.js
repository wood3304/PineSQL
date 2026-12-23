'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  splitStatements, splitStatementsWithRanges, findCurrentStatement, isExecutableSql,
} = require('../src/shared/sql-utils');
const { Store } = require('../src/main/store');
const { DbManager, normalizeError } = require('../src/main/database');
const { exportResult } = require('../src/main/exporters');

// MySQL 集成测试使用的实例，可通过环境变量覆盖；不可用时该用例会自动跳过
const MYSQL = {
  host: process.env.PINESQL_TEST_HOST || '127.0.0.1',
  port: Number(process.env.PINESQL_TEST_PORT || 33306),
  user: process.env.PINESQL_TEST_USER || 'pinesql_app',
  password: process.env.PINESQL_TEST_PASSWORD || 'PineSQL@2026',
  database: process.env.PINESQL_TEST_DB || 'pinesql_demo',
};

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('SQL 切分：字符串与注释中的分号不会被误切', () => {
  const sql = `SELECT ';' AS a, "x;y" AS b;
  -- comment; with semicolon
  SELECT 2 /* ; */;
  SELECT 3;`;
  const parts = splitStatements(sql);
  assert.equal(parts.length, 3);
  assert.match(parts[0], /^SELECT ';'/);
  assert.match(parts[1], /SELECT 2/);
  assert.equal(parts[2], 'SELECT 3');
});

test('SQL 切分：忽略纯注释与空语句', () => {
  assert.deepEqual(splitStatements('  -- only comment\n; ; /* x */ ;'), []);
  assert.equal(isExecutableSql('-- nothing\n'), false);
  assert.equal(isExecutableSql('/*!40101 SET NAMES utf8mb4 */;'), true);
});

test('SQL 切分：支持 DELIMITER 存储过程', () => {
  const sql = `DELIMITER $$
CREATE PROCEDURE p()
BEGIN
  SELECT 1;
  SELECT 2;
END$$
DELIMITER ;
CALL p();`;
  const parts = splitStatements(sql);
  assert.equal(parts.length, 2);
  assert.match(parts[0], /^CREATE PROCEDURE p\(\)/);
  assert.match(parts[0], /END$/);
  assert.equal(parts[1], 'CALL p()');
});

test('SQL 切分：转义引号与反引号', () => {
  const sql = "SELECT 'it''s;ok', 'a\\';b', `col;name` FROM t; SELECT 2";
  const parts = splitStatements(sql);
  assert.equal(parts.length, 2);
  assert.match(parts[0], /it''s;ok/);
});

test('光标定位当前语句', () => {
  const sql = 'SELECT 1;\nSELECT 2;\nSELECT 3;';
  const r = splitStatementsWithRanges(sql);
  assert.equal(r.length, 3);
  assert.equal(findCurrentStatement(sql, 3).text, 'SELECT 1');
  assert.equal(findCurrentStatement(sql, 14).text, 'SELECT 2');
  assert.equal(findCurrentStatement(sql, sql.length).text, 'SELECT 3');
  // 在两条语句之间的空白处，优先选择下一条
  assert.equal(findCurrentStatement(sql, 9).text, 'SELECT 2');
});

test('Store：连接密码默认保留，支持清空与加密', () => {
  const dir = tmpDir('pinesql-store-');
  const filePath = path.join(dir, 'data.json');
  const enc = (s) => Buffer.from('enc:' + s).toString('base64');
  const dec = (s) => Buffer.from(s, 'base64').toString().replace(/^enc:/, '');
  const store = new Store({ filePath, encrypt: enc, decrypt: dec });
  const rec = store.saveConnection({ name: '本地', host: '127.0.0.1', port: 3306, user: 'root', password: 'secret' });
  assert.equal(rec.secretType, 'safe');
  assert.equal(store.getConnectionPassword(rec), 'secret');
  assert.ok(!JSON.stringify(store.listConnections()).includes('enc:secret'));
  assert.notEqual(rec.secret, 'secret');

  // 不带密码保存 -> 保留原密码
  const updated = store.saveConnection({ id: rec.id, name: '本地2', host: '127.0.0.1', port: 3306, user: 'root' });
  assert.equal(store.getConnectionPassword(updated), 'secret');

  // clearPassword 清空
  const cleared = store.saveConnection({ id: rec.id, name: '本地2', host: '127.0.0.1', port: 3306, user: 'root', clearPassword: true });
  assert.equal(cleared.secretType, 'none');
  assert.equal(store.getConnectionPassword(cleared), '');

  // 重新加载仍持久化
  const reloaded = new Store({ filePath, encrypt: enc, decrypt: dec });
  assert.equal(reloaded.listConnections().length, 1);
  assert.equal(reloaded.listConnections()[0].name, '本地2');
});

test('Store：历史、片段与设置', () => {
  const dir = tmpDir('pinesql-store2-');
  const store = new Store({ filePath: path.join(dir, 'data.json') });
  for (let i = 0; i < 305; i++) store.addHistory({ sql: `SELECT ${i}`, status: 'success' });
  assert.equal(store.listHistory().length, 300);
  assert.equal(store.listHistory()[0].sql, 'SELECT 304');
  const snip = store.saveSnippet({ name: '活跃用户', sql: 'SELECT * FROM users' });
  assert.equal(store.listSnippets().length, 1);
  assert.equal(store.saveSnippet({ id: snip.id, name: '活跃用户2', sql: 'SELECT 1' }).id, snip.id);
  assert.equal(store.listSnippets().length, 1);
  const settings = store.updateSettings({ editorFontSize: 999, maxRows: 5, theme: 'dark', bogus: 1 });
  assert.equal(settings.editorFontSize, 24);
  assert.equal(settings.maxRows, 100);
  assert.equal(settings.theme, 'dark');
  assert.equal('bogus' in settings, false);
  store.deleteSnippet(snip.id);
  assert.equal(store.listSnippets().length, 0);
});

test('错误归一化：常见错误有中文提示', () => {
  const e = normalizeError({ code: 'ER_ACCESS_DENIED_ERROR', errno: 1045, sqlMessage: 'Access denied' });
  assert.equal(e.code, 'ER_ACCESS_DENIED_ERROR');
  assert.match(e.hint, /密码/);
  const timeout = normalizeError({ code: 'ETIMEDOUT', message: 'connect ETIMEDOUT' });
  assert.match(timeout.hint, /超时/);
});

test('导出：CSV / JSON / SQL / Markdown / XLSX', async () => {
  const dir = tmpDir('pinesql-export-');
  const columns = [{ name: 'id', type: 'INT' }, { name: 'name', type: 'VARCHAR' }, { name: 'note', type: 'TEXT' }];
  const rows = [
    [1, '林晚晴', '喜欢 "引号", 逗号\n和换行'],
    [2, null, "O'Brien \\ test"],
    [3, '=SUM(A1:A2)', '| pipe |'],
  ];

  const csvPath = path.join(dir, 'out.csv');
  await exportResult({ format: 'csv', columns, rows, filePath: csvPath });
  const csv = fs.readFileSync(csvPath, 'utf8');
  assert.ok(csv.startsWith('\uFEFFid,name,note'));
  assert.ok(csv.includes('"喜欢 ""引号"", 逗号\n和换行"'));
  assert.ok(csv.includes('\r\n2,,O\'Brien \\ test\r\n'));
  assert.ok(csv.includes('3,=SUM(A1:A2),| pipe |'));

  const jsonPath = path.join(dir, 'out.json');
  await exportResult({ format: 'json', columns, rows, filePath: jsonPath });
  const json = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  assert.equal(json.length, 3);
  assert.equal(json[1].name, null);
  assert.equal(json[1].note, "O'Brien \\ test");
  assert.equal(json[0].note, '喜欢 "引号", 逗号\n和换行');

  const sqlPath = path.join(dir, 'out.sql');
  await exportResult({ format: 'sql', columns, rows, filePath: sqlPath, tableName: 'pinesql_demo.users' });
  const sql = fs.readFileSync(sqlPath, 'utf8');
  assert.ok(sql.startsWith('INSERT INTO `pinesql_demo`.`users` (`id`, `name`, `note`) VALUES'));
  assert.ok(sql.includes("'O''Brien \\\\ test'"));
  assert.ok(sql.includes('(2, NULL'));

  const mdPath = path.join(dir, 'out.md');
  await exportResult({ format: 'md', columns, rows, filePath: mdPath });
  assert.ok(fs.readFileSync(mdPath, 'utf8').includes('\\| pipe \\|'));

  const xlsxPath = path.join(dir, 'out.xlsx');
  const stats = await exportResult({ format: 'xlsx', columns, rows, filePath: xlsxPath });
  assert.ok(stats.bytes > 1000);
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(xlsxPath);
  const ws = wb.worksheets[0];
  assert.equal(ws.getCell('B2').value, '林晚晴');
  assert.equal(ws.getCell('A4').value, 3);
});

test('MySQL 集成：连接、查询、元数据、取消与重连', async (t) => {
  const db = new DbManager();
  const okProfile = { id: 'test-conn', name: '测试连接', ...MYSQL, ssl: false };
  const profile = { id: 'test-conn', name: '测试连接', host: MYSQL.host, port: MYSQL.port, user: MYSQL.user, database: MYSQL.database, ssl: false };

  const ping = await db.testConnection(profile, MYSQL.password);
  if (!ping.ok) {
    t.skip(`测试 MySQL 不可用：${ping.error.message}`);
    return;
  }
  assert.match(ping.version, /^8\./);

  const bad = await db.testConnection(profile, 'definitely-wrong');
  assert.equal(bad.ok, false);
  assert.equal(bad.error.code, 'ER_ACCESS_DENIED_ERROR');
  assert.match(bad.error.hint, /密码/);

  const info = await db.connect(profile, MYSQL.password);
  assert.equal(info.connected, true);
  assert.equal(info.currentDatabase, 'pinesql_demo');
  assert.ok(db.isConnected('test-conn'));
  t.after(() => db.disconnectAll());

  // 基础结果集
  const res = await db.execute('test-conn', 'SELECT id, name, balance FROM users WHERE id <= 3 ORDER BY id');
  assert.equal(res.ok, true);
  assert.equal(res.results.length, 1);
  const rs = res.results[0];
  assert.equal(rs.kind, 'rows');
  assert.deepEqual(rs.columns.map((c) => c.name), ['id', 'name', 'balance']);
  assert.equal(rs.rowCount, 3);
  assert.equal(rs.rows[0][1], '林晚晴');
  assert.equal(typeof rs.rows[0][2], 'string'); // DECIMAL 保持字符串，避免精度丢失
  assert.equal(rs.columns[0].type, 'INT');

  // 多语句 + OK 包 + 行数限制
  const multi = await db.execute('test-conn', 'SELECT 1 AS a; SELECT 2 AS b; SET @x = 1', { maxRows: 1 });
  assert.equal(multi.ok, true);
  assert.equal(multi.results.length, 3);
  // LONGLONG 类型（如 COUNT(*) 与字面量）会以字符串返回，避免大整数精度丢失
  assert.equal(Number(multi.results[1].rows[0][0]), 2);
  assert.equal(multi.results[2].kind, 'ok');
  assert.equal(multi.results[2].affectedRows, 0);

  const limited = await db.execute('test-conn', 'SELECT * FROM users ORDER BY id', { maxRows: 5 });
  assert.equal(limited.results[0].truncated, true);
  assert.equal(limited.results[0].displayLimit, 5);
  assert.ok(limited.results[0].rows.length >= 12);

  // 语法错误 / 表不存在
  const syntaxErr = await db.execute('test-conn', 'SELEC 1');
  assert.equal(syntaxErr.ok, false);
  assert.equal(syntaxErr.error.code, 'ER_PARSE_ERROR');
  assert.ok(syntaxErr.error.hint.length > 0);

  const noTable = await db.execute('test-conn', 'SELECT * FROM not_a_table');
  assert.equal(noTable.ok, false);
  assert.equal(noTable.error.code, 'ER_NO_SUCH_TABLE');

  // 部分成功：第一条成功、第二条失败时保留第一条结果
  const partial = await db.execute('test-conn', 'SELECT 42 AS answer; SELECT * FROM missing_table');
  assert.equal(partial.ok, false);
  assert.equal(partial.results.length, 1);
  assert.equal(Number(partial.results[0].rows[0][0]), 42);

  // 空 SQL
  const empty = await db.execute('test-conn', '  -- nothing\n');
  assert.equal(empty.ok, false);
  assert.equal(empty.error.code, 'EMPTY_QUERY');

  // USE 切换数据库
  const used = await db.useDatabase('test-conn', 'analytics_demo');
  assert.equal(used.currentDatabase, 'analytics_demo');
  const metric = await db.execute('test-conn', 'SELECT COUNT(*) AS c FROM daily_metrics');
  assert.equal(Number(metric.results[0].rows[0][0]), 5);
  await db.useDatabase('test-conn', 'pinesql_demo');

  // 元数据
  const dbs = await db.listDatabases(profile, MYSQL.password);
  assert.ok(dbs.some((d) => d.name === 'pinesql_demo' && !d.system));
  assert.ok(dbs.some((d) => d.name === 'information_schema' && d.system));
  const tables = await db.listTables(profile, MYSQL.password, 'pinesql_demo');
  assert.deepEqual(tables.filter((x) => x.type === 'table').map((x) => x.name).sort(), ['order_items', 'orders', 'products', 'users']);
  assert.equal(tables.filter((x) => x.type === 'view').length, 2);
  const structure = await db.getStructure(profile, MYSQL.password, 'pinesql_demo', 'users');
  assert.equal(structure.columns.length, 8);
  assert.equal(structure.columns[0].name, 'id');
  assert.equal(structure.columns[0].key, 'PRI');
  assert.equal(structure.columns[1].comment, '姓名');
  assert.ok(structure.indexes.some((i) => i.primary && i.columns[0].column === 'id'));
  assert.ok(structure.indexes.some((i) => i.name === 'idx_users_role'));
  assert.match(structure.ddl, /CREATE TABLE `users`/);
  const viewStruct = await db.getStructure(profile, MYSQL.password, 'pinesql_demo', 'v_high_value_orders');
  assert.equal(viewStruct.table.type, 'view');
  assert.match(viewStruct.ddl, /CREATE.*VIEW/i);
  const schema = await db.getSchema(profile, MYSQL.password, 'pinesql_demo');
  const usersSchema = schema.tables.find((x) => x.name === 'users');
  assert.ok(usersSchema.columns.some((c) => c.name === 'email'));

  // 取消查询：KILL QUERY 立即中断当前语句，连接与会话（CONNECTION_ID）保持不变
  const cidBefore = db.getInfo('test-conn').connectionId;
  const pending = db.execute('test-conn', 'SELECT SLEEP(5)');
  await new Promise((r) => setTimeout(r, 250));
  const cancelled = await db.cancel('test-conn');
  assert.equal(cancelled, true);
  const cancelRes = await pending;
  assert.equal(cancelRes.ok, false);
  assert.equal(cancelRes.error.code, 'QUERY_CANCELLED');
  assert.equal(cancelRes.connectionAlive, true);
  assert.ok(cancelRes.durationMs < 2500, `取消失败：耗时 ${cancelRes.durationMs}ms，未及时中断 SLEEP(5)`);
  assert.equal(db.getInfo('test-conn').connectionId, cidBefore, '取消后应保留原连接会话');
  const afterCancel = await db.execute('test-conn', 'SELECT 7 AS lucky');
  assert.equal(afterCancel.ok, true);
  assert.equal(Number(afterCancel.results[0].rows[0][0]), 7);
});
