export const CONNECTION_COLORS = [
  { key: 'emerald', label: '松石绿', hex: '#34d399' },
  { key: 'sky', label: '天际蓝', hex: '#38bdf8' },
  { key: 'amber', label: '琥珀黄', hex: '#fbbf24' },
  { key: 'rose', label: '珊瑚红', hex: '#fb7185' },
  { key: 'violet', label: '紫藤', hex: '#a78bfa' },
  { key: 'slate', label: '岩灰', hex: '#94a3b8' },
];

export function connColor(key) {
  return (CONNECTION_COLORS.find((c) => c.key === key) || CONNECTION_COLORS[0]).hex;
}

export function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function cn(...parts) {
  return parts.filter(Boolean).join(' ');
}

export function formatNumber(n) {
  const num = Number(n);
  if (!Number.isFinite(num)) return String(n ?? '');
  return num.toLocaleString('zh-CN');
}

export function formatDuration(ms) {
  const num = Number(ms) || 0;
  if (num < 1) return '<1 ms';
  if (num < 1000) return `${Math.round(num)} ms`;
  if (num < 60000) return `${(num / 1000).toFixed(2)} s`;
  return `${Math.floor(num / 60000)} 分 ${Math.round((num % 60000) / 1000)} 秒`;
}

export function formatBytes(bytes) {
  let n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let i = -1;
  do {
    n /= 1024;
    i++;
  } while (n >= 1024 && i < units.length - 1);
  return `${n >= 100 ? n.toFixed(0) : n.toFixed(1)} ${units[i]}`;
}

const pad = (n) => String(n).padStart(2, '0');

export function formatClock(ts) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function formatDateTime(ts) {
  if (ts === null || ts === undefined || ts === '') return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateShort(ts) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return String(ts || '—');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diff <= 0) return '今天';
  if (diff === 1) return '昨天';
  if (d.getFullYear() === now.getFullYear()) return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
  return `${d.getFullYear()} 年 ${d.getMonth() + 1} 月 ${d.getDate()} 日`;
}

export function timeAgo(ts) {
  const diff = Date.now() - Number(ts);
  if (!Number.isFinite(diff)) return '';
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  if (diff < 7 * 86400000) return `${Math.floor(diff / 86400000)} 天前`;
  return formatDateShort(ts);
}

/** 去掉注释并压缩空白，便于在列表里展示 SQL 摘要 */
export function summarizeSql(sql, maxLen = 120) {
  let s = String(sql || '');
  s = s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  s = s.replace(/(^|\s)--[^\n]*/g, ' ');
  s = s.replace(/(^|\s)#[^\n]*/g, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  if (!s) s = String(sql || '').replace(/\s+/g, ' ').trim();
  if (maxLen && s.length > maxLen) s = s.slice(0, maxLen - 1) + '…';
  return s;
}

export function titleFromSql(sql) {
  const s = summarizeSql(sql, 0);
  if (!s) return '未命名查询';
  const m = s.match(/^(select|insert|update|delete|create|alter|drop|with|show|explain|call|replace|set|describe|desc|use|truncate|rename)\b/i);
  let title = s;
  if (m) title = s;
  return title.length > 26 ? title.slice(0, 25) + '…' : title;
}

export function cloneTab(tab) {
  return { ...tab };
}

export function quoteId(name) {
  return '`' + String(name).replace(/`/g, '``') + '`';
}

export function qualifiedName(db, table) {
  return `${quoteId(db)}.${quoteId(table)}`;
}

export const NUMERIC_TYPES = new Set([
  'TINYINT', 'SMALLINT', 'INT', 'MEDIUMINT', 'BIGINT', 'DECIMAL', 'FLOAT', 'DOUBLE', 'YEAR',
]);

export function cellDisplay(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }
  return String(value);
}

export function cellCopyValue(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch (_) {
      return String(value);
    }
  }
  return String(value);
}

export function toTSV(columns, rows) {
  const clean = (v) => {
    if (v === null || v === undefined) return '';
    return cellCopyValue(v).replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
  };
  const lines = [columns.map((c) => clean(c.name)).join('\t')];
  for (const row of rows) lines.push(row.map(clean).join('\t'));
  return lines.join('\n');
}

export function sanitizeFileName(name, fallback = 'export') {
  const s = String(name || '').replace(/[\\/:*?"<>|]+/g, '_').trim();
  return s || fallback;
}

/** 从查询语句粗略推断导出 SQL 时的目标表名 */
export function inferTableName(sql) {
  const s = summarizeSql(sql, 0);
  let m = s.match(/\bfrom\s+(`?[\w$]+`?\.`?[\w$]+`?|`?[\w$]+`?)/i);
  if (m) return stripQuotes(m[1]);
  m = s.match(/\b(?:insert\s+(?:ignore\s+)?into|replace\s+into|update)\s+(`?[\w$]+`?\.`?[\w$]+`?|`?[\w$]+`?)/i);
  if (m) return stripQuotes(m[1]);
  return '';
}

function stripQuotes(ident) {
  return String(ident).replace(/`/g, '');
}

export function isDdlSql(sql) {
  const s = summarizeSql(sql, 0);
  return /\b(create|alter|drop|rename|truncate)\b/i.test(s) && !/^\s*(select|show|explain)\b/i.test(s);
}

export function isDatabaseDdl(sql) {
  return /\b(create|drop)\s+(database|schema)\b/i.test(summarizeSql(sql, 0));
}

export function selectionPreview(text, maxLen = 24) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > maxLen ? s.slice(0, maxLen) + '…' : s;
}
