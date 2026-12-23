'use strict';

const fs = require('node:fs');
const path = require('node:path');

function columnNames(columns) {
  return columns.map((c, i) => {
    if (typeof c === 'string') return c;
    return c && c.name ? String(c.name) : `column_${i + 1}`;
  });
}

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }
  return String(value);
}

function csvEscape(value) {
  const s = cellText(value);
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function toCsv(columns, rows) {
  const names = columnNames(columns);
  const lines = [names.map(csvEscape).join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function uniqueKeys(names) {
  const seen = new Map();
  return names.map((n) => {
    const count = seen.get(n) || 0;
    seen.set(n, count + 1);
    return count === 0 ? n : `${n}_${count + 1}`;
  });
}

function toJson(columns, rows) {
  const keys = uniqueKeys(columnNames(columns));
  const out = rows.map((row) => {
    const obj = {};
    keys.forEach((k, i) => {
      obj[k] = row[i] === undefined ? null : row[i];
    });
    return obj;
  });
  return JSON.stringify(out, null, 2) + '\n';
}

function sqlLiteral(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : 'NULL';
  if (typeof value === 'boolean') return value ? '1' : '0';
  const s = typeof value === 'object' ? JSON.stringify(value) : String(value);
  const escaped = s
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "''")
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r')
    .replace(/\x1a/g, '\\Z');
  return `'${escaped}'`;
}

function quoteId(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

function toSql(columns, rows, tableName) {
  const names = columnNames(columns);
  const table = String(tableName || 'exported_rows').replace(/^`|`$/g, '');
  const tableSql = table.includes('.')
    ? table.split('.').map((p) => quoteId(p.replace(/^`|`$/g, ''))).join('.')
    : quoteId(table);
  const colSql = names.map(quoteId).join(', ');
  const chunks = [];
  const batchSize = 100;
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const values = batch.map((row) => `(${names.map((_, idx) => sqlLiteral(row[idx])).join(', ')})`).join(',\n');
    chunks.push(`INSERT INTO ${tableSql} (${colSql}) VALUES\n${values};`);
  }
  return chunks.join('\n\n') + (chunks.length ? '\n' : '');
}

function mdEscape(value) {
  if (value === null || value === undefined) return 'NULL';
  return cellText(value).replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function toMarkdown(columns, rows) {
  const names = columnNames(columns);
  const lines = [
    '| ' + names.map((n) => n.replace(/\|/g, '\\|')).join(' | ') + ' |',
    '| ' + names.map(() => '---').join(' | ') + ' |',
  ];
  for (const row of rows) lines.push('| ' + row.map(mdEscape).join(' | ') + ' |');
  return lines.join('\n') + '\n';
}

async function toXlsx(columns, rows, filePath) {
  // 延迟加载，缩短应用启动时间
  const ExcelJS = require('exceljs');
  const names = uniqueKeys(columnNames(columns));
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PineSQL';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('查询结果', { views: [{ state: 'frozen', ySplit: 1 }] });

  sheet.columns = names.map((name, idx) => {
    let width = Math.min(52, Math.max(12, name.length + 4));
    for (let r = 0; r < Math.min(rows.length, 200); r++) {
      const len = cellText(rows[r][idx]).length + 2;
      if (len > width) width = Math.min(52, len);
    }
    return { header: name, key: `c${idx}`, width };
  });

  const header = sheet.getRow(1);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF143D2F' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF2A6B52' } } };
  });

  for (const row of rows) {
    const values = {};
    names.forEach((_, idx) => {
      const v = row[idx];
      values[`c${idx}`] = v === null || v === undefined ? null : v;
    });
    sheet.addRow(values);
  }

  // 斑马纹，便于阅读长表格
  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    if (r % 2 === 0) {
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F8F6' } };
      });
    }
  }
  if (names.length > 0) {
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: names.length } };
  }
  await workbook.xlsx.writeFile(filePath);
}

/**
 * @param {object} opts {format, columns, rows, filePath, tableName}
 * @returns {{bytes:number, rows:number, format:string}}
 */
async function exportResult({ format, columns, rows, filePath, tableName }) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const fmt = String(format || 'csv').toLowerCase();
  const dataRows = Array.isArray(rows) ? rows : [];

  switch (fmt) {
    case 'csv':
      fs.writeFileSync(filePath, toCsv(columns, dataRows), 'utf8');
      break;
    case 'json':
      fs.writeFileSync(filePath, toJson(columns, dataRows), 'utf8');
      break;
    case 'sql':
      fs.writeFileSync(filePath, toSql(columns, dataRows, tableName), 'utf8');
      break;
    case 'md':
    case 'markdown':
      fs.writeFileSync(filePath, toMarkdown(columns, dataRows), 'utf8');
      break;
    case 'xlsx':
      await toXlsx(columns, dataRows, filePath);
      break;
    default:
      throw new Error(`不支持的导出格式：${format}`);
  }
  const stat = fs.statSync(filePath);
  return { bytes: stat.size, rows: dataRows.length, format: fmt };
}

module.exports = { exportResult, toCsv, toJson, toSql, toMarkdown, toXlsx };
