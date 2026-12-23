import { useState } from 'react';
import {
  Table2, Eye, ChevronRight, Play, Copy, RefreshCw, KeyRound, Columns3, ListTree, FileCode2,
  CircleAlert, Rows3, HardDrive, CalendarClock, Database, Info,
} from 'lucide-react';
import { cn, formatBytes, formatDateTime, formatNumber } from '../utils.js';
import { Spinner } from './ui.jsx';

function KeyBadge({ value }) {
  if (!value) return <span className="muted">—</span>;
  const cls = value === 'PRI' ? 'pri' : value === 'UNI' ? 'uni' : 'mul';
  return <span className={cn('key-badge', cls)}>{value}</span>;
}

function DefaultValue({ value }) {
  if (value === null || value === undefined) return <span className="muted">NULL</span>;
  if (value === '') return <code className="default-code">''</code>;
  const text = String(value);
  return <code className="default-code" title={text}>{text.length > 40 ? text.slice(0, 40) + '…' : text}</code>;
}

export default function StructureWorkspace({ tab, onRefresh, onBrowse, onCopy }) {
  const [sub, setSub] = useState('columns');
  const data = tab.data;
  const loading = tab.loading;
  const error = tab.error;
  const table = data ? data.table : null;
  const isView = table && table.type === 'view';

  const head = (
    <div className="struct-head">
      <div className="struct-title-row">
        <span className={cn('struct-icon', isView && 'view')}>
          {isView ? <Eye size={20} /> : <Table2 size={20} />}
        </span>
        <div className="struct-title-main">
          <div className="struct-crumb">
            <span className="struct-db"><Database size={13} />{tab.database}</span>
            <ChevronRight size={13} />
            <strong data-testid="structure-table-name">{tab.table}</strong>
            <span className={cn('object-badge', isView && 'view')}>{isView ? 'VIEW' : 'TABLE'}</span>
          </div>
          <div className="struct-sub">
            {table && table.comment ? table.comment : isView ? '视图定义与字段信息' : '数据表结构与索引信息'}
          </div>
        </div>
      </div>
      <div className="struct-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={() => onBrowse(tab.connectionId, tab.database, tab.table)} data-testid="structure-browse-btn">
          <Play size={13} fill="currentColor" />
          浏览数据
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => data && data.ddl && onCopy(data.ddl, 'DDL')}
          disabled={!data || !data.ddl}
          data-testid="structure-copy-ddl"
        >
          <Copy size={14} />
          复制 DDL
        </button>
        <button
          type="button"
          className="icon-btn struct-refresh"
          onClick={() => onRefresh(tab.id)}
          disabled={loading}
          title="刷新表结构"
          aria-label="刷新表结构"
          data-testid="structure-refresh-btn"
        >
          <RefreshCw size={16} className={cn(loading && 'spin')} />
        </button>
      </div>
    </div>
  );

  if (loading && !data) {
    return (
      <div className="struct-root" data-testid="structure-workspace">
        {head}
        <div className="struct-loading">
          <div className="struct-loading-skeleton">
            <div className="sk-row" style={{ width: '38%', height: 54 }} />
            <div className="sk-tiles">
              {[0, 1, 2, 3].map((i) => <div key={i} className="sk-tile" />)}
            </div>
            <div className="sk-row" style={{ width: '100%', height: 36 }} />
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="sk-row" style={{ width: `${92 - i * 4}%`, height: 26 }} />)}
          </div>
          <div className="struct-loading-label"><Spinner size={15} /> 正在读取表结构…</div>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="struct-root" data-testid="structure-workspace">
        {head}
        <div className="struct-error">
          <div className="struct-error-icon"><CircleAlert size={26} /></div>
          <h3>读取表结构失败</h3>
          <p>{error.message || '未知错误'}</p>
          {error.hint ? <div className="struct-error-hint">{error.hint}</div> : null}
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onRefresh(tab.id)}>
            <RefreshCw size={14} /> 重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!data) return null;

  const columns = data.columns || [];
  const indexes = data.indexes || [];
  const tiles = [
    { icon: HardDrive, label: '存储引擎', value: table.engine || (isView ? '视图' : '—') },
    { icon: Rows3, label: '估算行数', value: isView ? '—' : formatNumber(table.rowEstimate || 0) },
    { icon: Database, label: '数据与索引大小', value: formatBytes(table.sizeBytes || 0) },
    { icon: Info, label: '排序规则', value: table.collation || '—', mono: Boolean(table.collation) },
    { icon: CalendarClock, label: '最近更新', value: table.updatedAt ? formatDateTime(table.updatedAt) : '—' },
  ];

  return (
    <div className="struct-root" data-testid="structure-workspace">
      {head}
      <div className="struct-body">
        <div className="struct-tiles">
          {tiles.map((t) => {
            const Icon = t.icon;
            return (
              <div key={t.label} className="struct-tile">
                <span className="struct-tile-icon"><Icon size={15} /></span>
                <div className="struct-tile-main">
                  <span className="struct-tile-label">{t.label}</span>
                  <span className={cn('struct-tile-value', t.mono && 'mono')} title={t.value}>{t.value}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="struct-subbar">
          <div className="struct-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={sub === 'columns'} className={cn('struct-tab', sub === 'columns' && 'active')} onClick={() => setSub('columns')} data-testid="struct-tab-columns">
              <Columns3 size={14} /> 列 <span className="st-count">{columns.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={sub === 'indexes'} className={cn('struct-tab', sub === 'indexes' && 'active')} onClick={() => setSub('indexes')} data-testid="struct-tab-indexes">
              <ListTree size={14} /> 索引 <span className="st-count">{indexes.length}</span>
            </button>
            <button type="button" role="tab" aria-selected={sub === 'ddl'} className={cn('struct-tab', sub === 'ddl' && 'active')} onClick={() => setSub('ddl')} data-testid="struct-tab-ddl">
              <FileCode2 size={14} /> DDL
            </button>
          </div>
          {sub === 'columns' ? (
            <div className="struct-note">{isView ? '视图返回的列定义' : 'InnoDB 的行数为估算值，仅供参考'}</div>
          ) : null}
        </div>

        {sub === 'columns' ? (
          <div className="struct-table-wrap">
            <table className="struct-table" data-testid="structure-columns-table">
              <thead>
                <tr>
                  <th style={{ width: 46 }}>#</th>
                  <th style={{ width: 190 }}>列名</th>
                  <th style={{ width: 190 }}>数据类型</th>
                  <th style={{ width: 82 }}>允许空</th>
                  <th style={{ width: 76 }}>键</th>
                  <th style={{ width: 150 }}>默认值</th>
                  <th style={{ width: 150 }}>额外属性</th>
                  <th>注释</th>
                </tr>
              </thead>
              <tbody>
                {columns.map((c, i) => (
                  <tr key={c.name}>
                    <td className="st-num">{i + 1}</td>
                    <td>
                      <span className="st-col-name">{c.name}</span>
                      {c.generationExpression ? <span className="st-gen" title={c.generationExpression}>生成列</span> : null}
                    </td>
                    <td><code className="type-code">{c.type}</code></td>
                    <td>{c.nullable ? <span className="null-yes">YES</span> : <span className="null-no">NO</span>}</td>
                    <td><KeyBadge value={c.key} /></td>
                    <td><DefaultValue value={c.defaultValue} /></td>
                    <td className="st-extra">{c.extra || <span className="muted">—</span>}</td>
                    <td className="st-comment">{c.comment || <span className="muted">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        {sub === 'indexes' ? (
          <div className="struct-table-wrap">
            {indexes.length === 0 ? (
              <div className="struct-inline-empty">
                <ListTree size={22} />
                <span>该{isView ? '视图' : '表'}没有定义索引</span>
              </div>
            ) : (
              <table className="struct-table idx-table" data-testid="structure-indexes-table">
                <thead>
                  <tr>
                    <th style={{ width: 200 }}>索引名</th>
                    <th style={{ width: 110 }}>类型</th>
                    <th>包含字段（按顺序）</th>
                    <th style={{ width: 110 }}>基数</th>
                    <th style={{ width: 110 }}>方法</th>
                  </tr>
                </thead>
                <tbody>
                  {indexes.map((idx) => (
                    <tr key={idx.name}>
                      <td>
                        <span className="idx-name">
                          {idx.primary ? <KeyRound size={14} className="idx-key pri" /> : <KeyRound size={14} className="idx-key" />}
                          {idx.name}
                        </span>
                      </td>
                      <td>
                        <span className={cn('idx-badge', idx.primary ? 'pri' : idx.unique ? 'uni' : 'normal')}>
                          {idx.primary ? 'PRIMARY' : idx.unique ? 'UNIQUE' : 'INDEX'}
                        </span>
                      </td>
                      <td>
                        <div className="idx-cols">
                          {idx.columns.map((c, ci) => (
                            <span key={`${c.column}-${ci}`} className="idx-col">
                              <span className="idx-seq">{c.seq}</span>
                              {c.column}
                              {c.subPart ? <em>({c.subPart})</em> : null}
                              {c.collation === 'D' ? <em className="idx-desc">DESC</em> : null}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="st-num-left">{formatNumber(idx.cardinality || 0)}</td>
                      <td className="st-extra">{idx.type || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : null}

        {sub === 'ddl' ? (
          <div className="ddl-wrap">
            <div className="ddl-head">
              <span className="ddl-title"><FileCode2 size={14} /> CREATE 语句</span>
              <button type="button" className="btn btn-ghost btn-xs" onClick={() => onCopy(data.ddl, 'DDL')} disabled={!data.ddl}>
                <Copy size={13} /> 复制
              </button>
            </div>
            <pre className="ddl-code" data-testid="structure-ddl">{data.ddl || '-- 没有可显示的 DDL，可能是当前用户没有足够的权限。'}</pre>
          </div>
        ) : null}
      </div>
    </div>
  );
}
