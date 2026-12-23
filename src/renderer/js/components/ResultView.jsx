import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Copy, Download, ChevronDown, FileText, FileSpreadsheet, Braces, FileCode2, ArrowUp, ArrowDown,
  ChevronsUpDown, ArrowLeft, ArrowRight, Info, CircleAlert, CheckCircle2, Table2, Rows3, SquareTerminal,
  Lightbulb, Clock3, ListChecks, CornerDownLeft,
} from 'lucide-react';
import { api } from '../api.js';
import {
  cn, formatDuration, formatNumber, cellDisplay, cellCopyValue, toTSV, NUMERIC_TYPES,
} from '../utils.js';
import { Kbd, Spinner } from './ui.jsx';

const PAGE_SIZE = 100;

const EXPORT_FORMATS = [
  { format: 'csv', label: 'CSV 文件', ext: '.csv', desc: '通用表格格式，兼容 Excel', icon: FileText },
  { format: 'xlsx', label: 'Excel 工作簿', ext: '.xlsx', desc: '带表头样式的电子表格', icon: FileSpreadsheet },
  { format: 'json', label: 'JSON 文件', ext: '.json', desc: '对象数组，便于程序处理', icon: Braces },
  { format: 'sql', label: 'SQL 脚本', ext: '.sql', desc: 'INSERT 语句，可重新导入', icon: FileCode2 },
  { format: 'md', label: 'Markdown 表格', ext: '.md', desc: '适合文档与知识库', icon: FileText },
];

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function ResultGrid({ result, onToast }) {
  const columns = result.columns || [];
  const limitedRows = useMemo(
    () => (result.rows || []).slice(0, result.displayLimit === undefined ? (result.rows || []).length : result.displayLimit),
    [result]
  );
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const scrollRef = useRef(null);

  useEffect(() => {
    setSort(null);
    setPage(0);
    setSelected(null);
  }, [result]);

  const sortedRows = useMemo(() => {
    if (!sort) return limitedRows;
    const { col, dir } = sort;
    const numeric = NUMERIC_TYPES.has(columns[col] && columns[col].type);
    const indexed = limitedRows.map((row, idx) => ({ row, idx }));
    indexed.sort((a, b) => {
      const va = a.row[col];
      const vb = b.row[col];
      const aNull = va === null || va === undefined;
      const bNull = vb === null || vb === undefined;
      if (aNull && bNull) return a.idx - b.idx;
      if (aNull) return 1;
      if (bNull) return -1;
      let cmp = 0;
      if (numeric) {
        const na = Number(va);
        const nb = Number(vb);
        if (Number.isFinite(na) && Number.isFinite(nb)) cmp = na - nb;
        else cmp = String(va).localeCompare(String(vb), 'zh-CN', { numeric: true });
      } else if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va).localeCompare(String(vb), 'zh-CN', { numeric: true, sensitivity: 'base' });
      }
      return cmp !== 0 ? cmp * dir : a.idx - b.idx;
    });
    return indexed.map((x) => x.row);
  }, [limitedRows, sort, columns]);

  const widths = useMemo(() => {
    // 中文字符按 2 个等宽字符计算，避免列宽估算偏窄
    const units = (text) => {
      let n = 0;
      for (const ch of String(text)) n += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 2 : 1;
      return n;
    };
    const sample = limitedRows.slice(0, 80);
    return columns.map((col, ci) => {
      // 表头：列名 + 类型 + 排序图标与内边距
      const headerW = (units(col.name || '') + units(col.type || '')) * 6.4 + 56;
      let bodyW = 0;
      for (const row of sample) {
        const text = cellDisplay(row[ci]);
        bodyW = Math.max(bodyW, Math.min(units(text), 64) * 7.2 + 28);
      }
      return Math.max(104, Math.min(360, Math.round(Math.max(headerW, bodyW))));
    });
  }, [columns, limitedRows]);

  const pageCount = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const start = safePage * PAGE_SIZE;
  const pageRows = sortedRows.slice(start, start + PAGE_SIZE);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [safePage, sort]);

  const toggleSort = (colIdx) => {
    setSelected(null);
    setPage(0);
    setSort((prev) => {
      if (!prev || prev.col !== colIdx) return { col: colIdx, dir: 1 };
      if (prev.dir === 1) return { col: colIdx, dir: -1 };
      return null;
    });
  };

  const copyCell = async (value) => {
    try {
      await api.copyText(cellCopyValue(value));
      const preview = cellCopyValue(value).replace(/\s+/g, ' ');
      onToast('已复制单元格', { type: 'success', detail: preview.length > 42 ? preview.slice(0, 42) + '…' : preview });
    } catch (_) {
      onToast('复制失败', { type: 'error' });
    }
  };

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'c' && selected) {
      const row = pageRows[selected.r];
      if (row) {
        e.preventDefault();
        copyCell(row[selected.c]);
      }
    }
  };

  return (
    <div className="grid-wrap">
      {result.truncated ? (
        <div className="grid-banner">
          <Info size={14} />
          <span>
            查询返回 <strong>{formatNumber(result.rowCount)}</strong> 行，当前展示与排序仅加载前 <strong>{formatNumber(result.displayLimit)}</strong> 行；导出时包含全部行。可在设置中调整展示上限。
          </span>
        </div>
      ) : null}
      <div className="grid-scroll" ref={scrollRef} tabIndex={0} onKeyDown={handleKeyDown} data-testid="result-grid">
        <table className="grid-table" style={{ width: widths.reduce((a, b) => a + b, 54), minWidth: '100%' }}>
          <colgroup>
            <col style={{ width: 54 }} />
            {widths.map((w, i) => <col key={i} style={{ width: w }} />)}
          </colgroup>
          <thead>
            <tr>
              <th className="grid-th rownum-th"><span className="rownum-head">#</span></th>
              {columns.map((col, i) => {
                const active = sort && sort.col === i;
                return (
                  <th key={`${col.name}-${i}`} className="grid-th">
                    <button
                      type="button"
                      className={cn('grid-th-btn', active && 'sorted')}
                      onClick={() => toggleSort(i)}
                      title={`${col.name} · ${col.type}\n点击切换排序`}
                    >
                      <span className="grid-th-text">
                        <span className="grid-col-name">{col.name}</span>
                        <span className="grid-col-type">{col.type}</span>
                      </span>
                      <span className={cn('grid-sort-icon', active && 'active')}>
                        {active ? (sort.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ChevronsUpDown size={13} />}
                      </span>
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.length === 0 ? (
              <tr>
                <td className="grid-empty-cell" colSpan={columns.length + 1}>
                  <div className="grid-empty">
                    <CheckCircle2 size={20} />
                    <span>查询成功，但没有返回任何行</span>
                  </div>
                </td>
              </tr>
            ) : (
              pageRows.map((row, rIdx) => (
                <tr key={start + rIdx} className="grid-row">
                  <td className="grid-rownum">{start + rIdx + 1}</td>
                  {columns.map((col, cIdx) => {
                    const v = row[cIdx];
                    const isNull = v === null || v === undefined;
                    const numeric = !isNull && NUMERIC_TYPES.has(col.type);
                    const isSelected = selected && selected.page === safePage && selected.r === rIdx && selected.c === cIdx;
                    const text = cellDisplay(v);
                    return (
                      <td
                        key={cIdx}
                        className={cn('grid-cell', numeric && 'numeric', isNull && 'null', isSelected && 'selected')}
                        onClick={() => setSelected({ page: safePage, r: rIdx, c: cIdx })}
                        onDoubleClick={() => copyCell(v)}
                        title={isNull ? 'NULL（双击复制）' : `${text.length > 600 ? text.slice(0, 600) + '…' : text}\n双击复制`}
                        data-testid="grid-cell"
                      >
                        {isNull ? <span className="cell-null">NULL</span> : text}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="grid-footer">
        <div className="grid-footer-info">
          {sortedRows.length === 0 ? (
            <span>共 0 行</span>
          ) : (
            <span>
              显示第 <strong>{formatNumber(start + 1)}</strong>–<strong>{formatNumber(Math.min(start + PAGE_SIZE, sortedRows.length))}</strong> 行，共{' '}
              <strong>{formatNumber(sortedRows.length)}</strong> 行
              {result.truncated ? `（展示上限 ${formatNumber(result.displayLimit)}）` : ''}
            </span>
          )}
          <span className="grid-hint">单击选中单元格 · 双击复制 · 点击表头排序</span>
        </div>
        {pageCount > 1 ? (
          <div className="grid-pager">
            <button
              type="button"
              className="pager-btn"
              disabled={safePage === 0}
              onClick={() => setPage(safePage - 1)}
              aria-label="上一页"
            >
              <ArrowLeft size={14} />
            </button>
            <span className="pager-label">第 <strong>{safePage + 1}</strong> / {pageCount} 页</span>
            <button
              type="button"
              className="pager-btn"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage(safePage + 1)}
              aria-label="下一页"
            >
              <ArrowRight size={14} />
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function MessagePanel({ result, onShowResult, rowResults }) {
  if (!result) return null;
  const err = result.error;

  if (err) {
    return (
      <div className="msg-scroll">
        <div className="msg-error-card" data-testid="query-error">
          <div className="msg-error-head">
            <span className="msg-error-icon"><CircleAlert size={20} /></span>
            <div className="msg-error-title">
              <h3>执行失败</h3>
              <div className="msg-error-meta">
                {err.code ? <span className="code-chip">{err.code}</span> : null}
                {err.errno ? <span className="meta-chip">errno {err.errno}</span> : null}
                {err.sqlState ? <span className="meta-chip">SQLSTATE {err.sqlState}</span> : null}
                <span className="meta-chip">耗时 {formatDuration(result.durationMs)}</span>
              </div>
            </div>
          </div>
          <div className="msg-error-message">{err.sqlMessage || err.message || '未知错误'}</div>
          {err.hint ? (
            <div className="msg-hint">
              <Lightbulb size={15} />
              <div><strong>排查建议</strong><span>{err.hint}</span></div>
            </div>
          ) : null}
          {rowResults.length > 0 ? (
            <div className="msg-partial">
              <Info size={14} />
              <span>这条 SQL 中前面的 {rowResults.length} 条语句已经执行成功，可切换到结果标签页查看。</span>
              <button type="button" className="link-btn" onClick={() => onShowResult(0)}>
                查看结果 1 <ArrowRight size={13} />
              </button>
            </div>
          ) : null}
          {err.statement ? (
            <details className="msg-details">
              <summary>查看 SQL 语句</summary>
              <pre>{err.statement}</pre>
            </details>
          ) : null}
        </div>
      </div>
    );
  }

  const results = result.results || [];
  const totalRows = results.filter((r) => r.kind === 'rows').reduce((n, r) => n + r.rowCount, 0);
  const totalAffected = results.filter((r) => r.kind === 'ok').reduce((n, r) => n + (r.affectedRows || 0), 0);
  let rowCounter = 0;

  return (
    <div className="msg-scroll">
      <div className="msg-success-card" data-testid="query-success">
        <div className="msg-success-head">
          <span className="msg-success-icon"><CheckCircle2 size={21} /></span>
          <div>
            <h3>执行成功</h3>
            <p>{results.length} 条语句已执行完成，耗时 {formatDuration(result.durationMs)}。</p>
          </div>
        </div>
        <div className="msg-stat-grid">
          <div className="msg-stat">
            <span className="msg-stat-icon"><ListChecks size={16} /></span>
            <div><strong>{results.length}</strong><span>执行语句</span></div>
          </div>
          <div className="msg-stat">
            <span className="msg-stat-icon"><Clock3 size={16} /></span>
            <div><strong>{formatDuration(result.durationMs)}</strong><span>总耗时</span></div>
          </div>
          <div className="msg-stat">
            <span className="msg-stat-icon"><Rows3 size={16} /></span>
            <div><strong>{formatNumber(totalRows)}</strong><span>返回行数</span></div>
          </div>
          <div className="msg-stat">
            <span className="msg-stat-icon"><CheckCircle2 size={16} /></span>
            <div><strong>{formatNumber(totalAffected)}</strong><span>影响行数</span></div>
          </div>
        </div>
      </div>

      <div className="msg-stmt-list">
        {results.map((r, idx) => {
          let viewIdx = -1;
          if (r.kind === 'rows') {
            viewIdx = rowCounter;
            rowCounter++;
          }
          const ok = r.kind === 'ok';
          return (
            <div key={idx} className="msg-stmt">
              <span className={cn('msg-stmt-icon', ok ? 'ok' : 'rows')}>
                {ok ? <CheckCircle2 size={15} /> : <Table2 size={15} />}
              </span>
              <div className="msg-stmt-main">
                <div className="msg-stmt-title">语句 {idx + 1}</div>
                <div className="msg-stmt-sql">{r.statement}</div>
              </div>
              <div className="msg-stmt-side">
                <div className="msg-stmt-result">
                  {ok
                    ? r.affectedRows > 0
                      ? `影响 ${formatNumber(r.affectedRows)} 行${r.insertId && r.insertId !== '0' ? ` · 自增 ID ${r.insertId}` : ''}`
                      : r.info || '执行成功'
                    : `返回 ${formatNumber(r.rowCount)} 行`}
                </div>
                <div className="msg-stmt-meta">{formatDuration(r.durationMs)}</div>
              </div>
              {r.kind === 'rows' ? (
                <button type="button" className="btn btn-ghost btn-xs" onClick={() => onShowResult(viewIdx)}>
                  查看结果 <ArrowRight size={12} />
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ResultPanel({ result, running, defaultName, tableName, onToast }) {
  const rowResults = (result && result.results ? result.results : []).filter((r) => r.kind === 'rows');
  const [view, setView] = useState('message');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportUp, setExportUp] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportRef = useRef(null);

  useEffect(() => {
    if (!result) {
      setView('message');
      return;
    }
    const first = (result.results || []).findIndex((r) => r.kind === 'rows');
    if (result.ok && first >= 0) setView(first);
    else setView('message');
  }, [result]);

  useEffect(() => {
    setExportOpen(false);
  }, [view, result]);

  useEffect(() => {
    if (!exportOpen) return undefined;
    const onDown = (e) => {
      if (exportRef.current && !exportRef.current.contains(e.target)) setExportOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setExportOpen(false);
    };
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [exportOpen]);

  if (running) {
    return (
      <div className="result-loading" data-testid="result-loading">
        <div className="result-loading-orb"><Spinner size={24} /></div>
        <div className="result-loading-title">正在执行查询…</div>
        <div className="result-loading-sub">结果会在执行完成后显示在这里，可以点击工具栏的「取消」中止。</div>
      </div>
    );
  }

  if (!result) {
    return (
      <div className="result-empty" data-testid="result-empty">
        <div className="result-empty-art">
          <span className="re-ring r1" />
          <span className="re-ring r2" />
          <span className="re-icon"><Table2 size={28} /></span>
        </div>
        <div className="result-empty-title">运行 SQL，结果会显示在这里</div>
        <p className="result-empty-text">在编辑器中输入语句，使用快捷键或点击「运行」按钮执行当前语句或选中的 SQL。</p>
        <div className="result-empty-keys">
          <span><Kbd>Ctrl</Kbd><Kbd>Enter</Kbd> 运行</span>
          <span><Kbd>Ctrl</Kbd><Kbd>N</Kbd> 新建查询</span>
          <span><Kbd>Ctrl</Kbd><Kbd>Space</Kbd> 补全</span>
        </div>
      </div>
    );
  }

  const isMessage = view === 'message';
  const activeResult = isMessage ? null : rowResults[view];

  const handleCopyAll = async () => {
    if (!activeResult) return;
    try {
      const rows = activeResult.rows.slice(0, activeResult.displayLimit === undefined ? activeResult.rows.length : activeResult.displayLimit);
      await api.copyText(toTSV(activeResult.columns, rows));
      onToast('已复制到剪贴板', { type: 'success', detail: `${formatNumber(rows.length)} 行 · 制表符分隔，可直接粘贴到 Excel` });
    } catch (_) {
      onToast('复制失败', { type: 'error' });
    }
  };

  const toggleExport = () => {
    if (!exportOpen && exportRef.current) {
      // 导出按钮位于工作区底部时，菜单向下展开会被工作区卡片裁掉，需要改为向上展开
      const rect = exportRef.current.getBoundingClientRect();
      const card = exportRef.current.closest('.workspace-card');
      const bottom = card ? card.getBoundingClientRect().bottom : window.innerHeight;
      setExportUp(bottom - rect.bottom < 336);
    }
    setExportOpen((v) => !v);
  };

  const handleExport = async (format) => {
    if (!activeResult || exporting) return;
    setExportOpen(false);
    setExporting(true);
    try {
      const base = `${(defaultName || 'query-result').replace(/[\\/:*?"<>|]+/g, '_')}-${stamp()}`;
      const res = await api.exportResult({
        format,
        columns: activeResult.columns,
        rows: activeResult.rows,
        defaultName: base,
        tableName: tableName || '',
      });
      if (res.canceled) return;
      onToast('导出成功', {
        type: 'success',
        detail: `${formatNumber(res.rows)} 行 · ${(res.bytes / 1024).toFixed(1)} KB`,
        hint: res.path,
        action: { label: '打开文件夹', onClick: () => api.showItemInFolder(res.path) },
      });
    } catch (err) {
      onToast('导出失败', { type: 'error', detail: err.message || String(err), hint: err.hint || '' });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="result-panel" data-testid="result-panel">
      <div className="result-head">
        <div className="result-tabs" role="tablist">
          {rowResults.map((r, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={view === i}
              className={cn('result-tab', view === i && 'active')}
              onClick={() => setView(i)}
              data-testid={`result-tab-${i}`}
            >
              <Table2 size={14} />
              结果 {rowResults.length > 1 ? i + 1 : ''}
              <span className="rt-count">{formatNumber(r.rowCount)}</span>
            </button>
          ))}
          <button
            type="button"
            role="tab"
            aria-selected={isMessage}
            className={cn('result-tab', isMessage && 'active')}
            onClick={() => setView('message')}
            data-testid="result-tab-message"
          >
            {result.error ? <CircleAlert size={14} className="rt-error-icon" /> : <SquareTerminal size={14} />}
            消息
            {result.error ? <span className="rt-error-dot" /> : null}
          </button>
        </div>

        {!isMessage && activeResult ? (
          <div className="result-tools">
            <span className="res-stat"><Rows3 size={13} /> {formatNumber(activeResult.rowCount)} 行</span>
            <span className="res-stat"><Clock3 size={13} /> {formatDuration(activeResult.durationMs)}</span>
            <span className="res-divider" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={handleCopyAll} title="复制全部结果（制表符分隔）" data-testid="copy-result">
              <Copy size={14} /> 复制
            </button>
            <div className="export-wrap" ref={exportRef}>
              <button
                type="button"
                className={cn('btn btn-soft btn-sm', exportOpen && 'open')}
                onClick={toggleExport}
                disabled={exporting}
                data-testid="export-btn"
              >
                {exporting ? <Spinner size={14} /> : <Download size={14} />}
                导出
                <ChevronDown size={13} className={cn('chev', exportOpen && 'rot')} />
              </button>
              {exportOpen ? (
                <div className={cn('export-menu', exportUp && 'up')} role="menu" data-testid="export-menu">
                  <div className="export-menu-head">
                    <span>导出当前结果</span>
                    <span className="export-menu-count">{formatNumber(activeResult.rowCount)} 行</span>
                  </div>
                  {EXPORT_FORMATS.map((f) => {
                    const Icon = f.icon;
                    return (
                      <button
                        key={f.format}
                        type="button"
                        role="menuitem"
                        className="export-item"
                        onClick={() => handleExport(f.format)}
                        data-testid={`export-${f.format}`}
                      >
                        <span className="export-item-icon"><Icon size={16} /></span>
                        <span className="export-item-main">
                          <span className="export-item-label">{f.label} <em>{f.ext}</em></span>
                          <span className="export-item-desc">{f.desc}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <div className="result-body">
        {isMessage ? (
          <MessagePanel
            result={result}
            rowResults={rowResults}
            onShowResult={(idx) => setView(Math.max(0, Math.min(idx, rowResults.length - 1)))}
          />
        ) : activeResult ? (
          <ResultGrid result={activeResult} onToast={onToast} />
        ) : null}
      </div>
    </div>
  );
}
