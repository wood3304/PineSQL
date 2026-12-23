'use strict';

/**
 * SQL 语句切分工具（主进程与渲染进程共用）。
 * 支持：单/双引号、反引号、行注释、块注释、DELIMITER 指令。
 * splitStatementsWithRanges 返回去掉首尾空白后的语句文本及在原文中的起止位置。
 */

function isSpace(ch) {
  return ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n';
}

function splitStatementsWithRanges(input) {
  const text = String(input == null ? '' : input);
  const len = text.length;
  const ranges = [];
  let delimiter = ';';
  let i = 0;
  let stmtStart = 0;
  let hasCode = false;

  function pushStatement(end) {
    if (!hasCode) return;
    let s = stmtStart;
    let e = end;
    while (s < e && isSpace(text[s])) s++;
    while (e > s && isSpace(text[e - 1])) e--;
    if (e > s) ranges.push({ text: text.slice(s, e), start: s, end: e });
  }

  while (i < len) {
    // DELIMITER 指令：仅出现在行首（允许前导空白）
    if ((i === 0 || text[i - 1] === '\n') && (text[i] === ' ' || text[i] === '\t' || /D/i.test(text[i]))) {
      const rest = text.slice(i);
      const m = /^[ \t]*DELIMITER[ \t]+([^\s]+)[ \t]*(?:\r?\n|$)/i.exec(rest);
      if (m) {
        if (hasCode) pushStatement(i);
        const consumed = m[0].length;
        i += consumed;
        delimiter = m[1];
        stmtStart = i;
        hasCode = false;
        continue;
      }
    }

    const ch = text[i];

    // 自定义分隔符
    if (delimiter && text.startsWith(delimiter, i)) {
      pushStatement(i);
      i += delimiter.length;
      stmtStart = i;
      hasCode = false;
      continue;
    }

    // 行注释：-- 后必须跟空白/行尾
    if (ch === '-' && text[i + 1] === '-' && (i + 2 >= len || isSpace(text[i + 2]))) {
      while (i < len && text[i] !== '\n') i++;
      continue;
    }
    if (ch === '#') {
      while (i < len && text[i] !== '\n') i++;
      continue;
    }

    // 块注释
    if (ch === '/' && text[i + 1] === '*') {
      const versionComment = text[i + 2] === '!';
      if (versionComment) hasCode = true;
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? len : end + 2;
      continue;
    }

    // 引号字符串 / 标识符
    if (ch === "'" || ch === '"' || ch === '`') {
      hasCode = true;
      const quote = ch;
      i++;
      while (i < len) {
        const c = text[i];
        if (c === '\\' && quote !== '`') {
          i += 2;
          continue;
        }
        if (c === '\\' && quote === '`') {
          i += 2;
          continue;
        }
        if (c === quote) {
          if (text[i + 1] === quote) {
            i += 2;
            continue;
          }
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (!isSpace(ch)) hasCode = true;
    i++;
  }

  pushStatement(len);
  return ranges;
}

function splitStatements(input) {
  return splitStatementsWithRanges(input).map((r) => r.text);
}

/**
 * 返回光标所在的语句（未选中文本时用于“运行当前语句”）。
 */
function findCurrentStatement(sql, cursor) {
  const text = String(sql == null ? '' : sql);
  const pos = Math.max(0, Math.min(Number.isFinite(cursor) ? cursor : text.length, text.length));
  const ranges = splitStatementsWithRanges(text);
  if (ranges.length === 0) return { text: '', start: 0, end: 0 };

  const inside = ranges.find((r) => pos >= r.start && pos <= r.end);
  if (inside) return inside;

  const next = ranges.find((r) => r.start > pos);
  if (next) return next;
  return ranges[ranges.length - 1];
}

/** 只包含空白或注释的 SQL 不需要发送到服务端 */
function isExecutableSql(sql) {
  const ranges = splitStatementsWithRanges(sql);
  return ranges.length > 0;
}

module.exports = {
  splitStatements,
  splitStatementsWithRanges,
  findCurrentStatement,
  isExecutableSql,
};
