import {
  Plus, SquareTerminal, Database, Wifi, History as HistoryIcon, Bookmark, ArrowRight, CheckCircle2,
  XCircle, Clock, FolderTree, Sparkles, FileDown, ShieldCheck, Plug, CircleAlert, RefreshCw,
} from 'lucide-react';
import { cn, connColor, formatDuration, formatNumber, summarizeSql, timeAgo } from '../utils.js';
import { Spinner } from './ui.jsx';

function greetingText() {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function todayText() {
  const d = new Date();
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()];
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${week}`;
}

function HeroArt() {
  return (
    <div className="hero-art" aria-hidden="true">
      <div className="hero-glow hero-glow-a" />
      <div className="hero-glow hero-glow-b" />
      <div className="hero-query-card">
        <div className="hq-bar">
          <span className="hq-dots"><i /><i /><i /></span>
          <span className="hq-file">customer_report.sql</span>
          <span className="hq-tag">MySQL</span>
        </div>
        <pre className="hq-code">
          <span className="k">SELECT</span> u.name, <span className="f">COUNT</span>(o.id) <span className="k">AS</span> orders{'\n'}
          <span className="k">FROM</span> users u <span className="k">LEFT JOIN</span> orders o{'\n'}
          <span className="k">  ON</span> o.user_id = u.id{'\n'}
          <span className="k">GROUP BY</span> u.id <span className="k">ORDER BY</span> orders <span className="k">DESC</span>;
        </pre>
        <div className="hq-table">
          <div className="hq-tr hq-th"><span>name</span><span>orders</span></div>
          <div className="hq-tr"><span>林晚晴</span><span>4</span></div>
          <div className="hq-tr"><span>陈嘉树</span><span>3</span></div>
          <div className="hq-tr"><span>沈知遥</span><span>3</span></div>
        </div>
        <div className="hq-foot">
          <span className="hq-ok"><CheckCircle2 size={12} /> 查询成功</span>
          <span>12 行 · 8 ms</span>
        </div>
      </div>
      <div className="hero-float-card">
        <span className="hero-float-icon"><ShieldCheck size={14} /></span>
        <div>
          <div className="hero-float-title">密码已加密保存</div>
          <div className="hero-float-sub">Windows 系统级保护</div>
        </div>
      </div>
    </div>
  );
}

export default function Welcome({
  connections, connected, connecting, history, snippets,
  onNewConnection, onCardClick, onNewQuery, onOpenHistory, onPanelChange,
}) {
  const connectedList = Object.values(connected);
  const onlineCount = connectedList.length;
  const successCount = history.filter((h) => h.status === 'success').length;
  const rate = history.length > 0 ? Math.round((successCount / history.length) * 100) : null;
  const quickConnections = connections.slice(0, 4);
  const recentHistory = history.slice(0, 5);

  return (
    <div className="welcome" data-testid="welcome">
      <div className="welcome-top">
        <div>
          <h1>工作台</h1>
          <p>管理连接、浏览数据库对象，或者直接开始写一条 SQL。</p>
        </div>
        <div className="welcome-top-right">
          <span className="date-chip">{todayText()}</span>
        </div>
      </div>

      <section className="hero">
        <div className="hero-copy">
          <div className="hero-eyebrow"><Sparkles size={13} /> PINESQL · MYSQL WORKSPACE</div>
          <h2>
            {greetingText()}，{connections.length > 0 ? '欢迎回到 PineSQL' : '从连接第一个数据库开始'}
          </h2>
          <p className="hero-sub">
            {connections.length > 0
              ? onlineCount > 0
                ? `当前有 ${onlineCount} 个连接在线。继续探索数据，或者新建一个查询标签页。`
                : '连接已保存，随时可以一键接入。选择一个连接开始今天的工作。'
              : '添加你的 MySQL 连接信息，即可在一个清爽的桌面工作台里浏览对象、编写并运行 SQL、导出结果。'}
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-hero-primary" onClick={onNewConnection} data-testid="hero-new-connection">
              <Plus size={16} />
              新建连接
            </button>
            <button type="button" className="btn btn-hero-ghost" onClick={onNewQuery} data-testid="hero-new-query">
              <SquareTerminal size={15} />
              新建查询
            </button>
          </div>
          <div className="hero-meta">
            <span><ShieldCheck size={13} /> 密码加密保存在本机</span>
            <span className="hero-meta-dot" />
            <span>支持 MySQL 5.7 / 8.x</span>
          </div>
        </div>
        <HeroArt />
      </section>

      <section className="stat-grid">
        <div className="stat-card">
          <div className="stat-icon emerald"><Database size={18} /></div>
          <div className="stat-main">
            <div className="stat-value">{connections.length}</div>
            <div className="stat-label">已保存连接</div>
          </div>
          <div className="stat-note">{onlineCount > 0 ? `${onlineCount} 个在线` : '尚未连接'}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon sky"><HistoryIcon size={18} /></div>
          <div className="stat-main">
            <div className="stat-value">{formatNumber(history.length)}</div>
            <div className="stat-label">查询历史</div>
          </div>
          <div className="stat-note">{rate === null ? '等待第一条 SQL' : `成功率 ${rate}%`}</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon amber"><Bookmark size={18} /></div>
          <div className="stat-main">
            <div className="stat-value">{snippets.length}</div>
            <div className="stat-label">SQL 片段</div>
          </div>
          <div className="stat-note">常用查询一键复用</div>
        </div>
        <div className="stat-card">
          <div className={cn('stat-icon', onlineCount > 0 ? 'emerald' : 'slate')}><Wifi size={18} /></div>
          <div className="stat-main">
            <div className="stat-value">{onlineCount}</div>
            <div className="stat-label">在线连接</div>
          </div>
          <div className="stat-note">{onlineCount > 0 ? connectedList[0].name : '连接后显示状态'}</div>
        </div>
      </section>

      <section className="welcome-grid">
        <div className="home-card">
          <div className="home-card-head">
            <div>
              <h3>快速连接</h3>
              <p>点击连接卡片直接接入，或打开对象浏览</p>
            </div>
            <button type="button" className="link-btn" onClick={() => onPanelChange('connections')}>
              全部连接 <ArrowRight size={13} />
            </button>
          </div>
          {quickConnections.length === 0 ? (
            <div className="home-empty">
              <div className="home-empty-art">
                <span className="home-empty-ring ring-1" />
                <span className="home-empty-ring ring-2" />
                <span className="home-empty-icon"><Database size={26} /></span>
              </div>
              <div className="home-empty-title">还没有数据库连接</div>
              <p>准备好主机地址、端口、用户名和密码，一分钟内完成接入。首次使用也可以先连接本机的 MySQL 试试。</p>
              <button type="button" className="btn btn-primary" onClick={onNewConnection}>
                <Plus size={15} /> 新建连接
              </button>
            </div>
          ) : (
            <div className="quick-list">
              {quickConnections.map((conn) => {
                const info = connected[conn.id];
                const isConnected = Boolean(info);
                const isBusy = Boolean(connecting[conn.id]);
                const hex = connColor(conn.color);
                return (
                  <button
                    key={conn.id}
                    type="button"
                    className={cn('quick-row', isConnected && 'online')}
                    onClick={() => onCardClick(conn)}
                    data-testid={`welcome-conn-${conn.name}`}
                  >
                    <span className="quick-avatar" style={{ backgroundColor: `${hex}1c`, color: hex, borderColor: `${hex}36` }}>
                      <Database size={16} />
                    </span>
                    <span className="quick-main">
                      <span className="quick-name">
                        {conn.name}
                        {isConnected ? <span className="quick-dot" /> : null}
                      </span>
                      <span className="quick-addr">{conn.user}@{conn.host}:{conn.port}</span>
                    </span>
                    <span className="quick-side">
                      {isBusy ? (
                        <span className="quick-busy"><Spinner size={14} /> 连接中</span>
                      ) : isConnected ? (
                        <>
                          <span className="quick-chip online">{info.currentDatabase || '已连接'}</span>
                          <span className="quick-action"><FolderTree size={13} /> 浏览</span>
                        </>
                      ) : (
                        <span className="quick-action"><Plug size={13} /> 连接</span>
                      )}
                    </span>
                  </button>
                );
              })}
              {connections.length > quickConnections.length ? (
                <div className="quick-more">还有 {connections.length - quickConnections.length} 个连接，可在左侧「连接管理」中查看。</div>
              ) : null}
            </div>
          )}
        </div>

        <div className="home-card">
          <div className="home-card-head">
            <div>
              <h3>最近查询</h3>
              <p>继续刚才的工作，或回顾执行结果</p>
            </div>
            <button type="button" className="link-btn" onClick={() => onPanelChange('history')}>
              全部历史 <ArrowRight size={13} />
            </button>
          </div>
          {recentHistory.length === 0 ? (
            <div className="home-empty slim">
              <div className="home-empty-art small">
                <span className="home-empty-icon"><SquareTerminal size={22} /></span>
              </div>
              <div className="home-empty-title">还没有查询记录</div>
              <p>新建一个查询标签页，按下 Ctrl + Enter 运行你的第一条 SQL。</p>
              <button type="button" className="btn btn-soft" onClick={onNewQuery}>
                <SquareTerminal size={14} /> 打开 SQL 编辑器
              </button>
            </div>
          ) : (
            <div className="recent-list">
              {recentHistory.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="recent-row"
                  onClick={() => onOpenHistory(item)}
                  data-testid="welcome-history-item"
                >
                  <span className={cn('recent-status', item.status)}>
                    {item.status === 'success' ? <CheckCircle2 size={15} /> : <CircleAlert size={15} />}
                  </span>
                  <span className="recent-main">
                    <span className="recent-sql">{summarizeSql(item.sql, 96)}</span>
                    <span className="recent-meta">
                      <span><Clock size={11} /> {timeAgo(item.executedAt)}</span>
                      <span>{formatDuration(item.durationMs)}</span>
                      {item.database ? <span className="recent-db">{item.database}</span> : null}
                      <span className="recent-conn">{item.connectionName}</span>
                    </span>
                  </span>
                  <ArrowRight size={14} className="recent-arrow" />
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="feature-strip">
        <div className="feature-item">
          <span className="feature-icon"><FolderTree size={16} /></span>
          <div><strong>对象浏览</strong><span>数据库、表、视图与字段一目了然</span></div>
        </div>
        <div className="feature-item">
          <span className="feature-icon"><Sparkles size={16} /></span>
          <div><strong>智能 SQL 编辑</strong><span>表名与字段自动补全，快捷键运行</span></div>
        </div>
        <div className="feature-item">
          <span className="feature-icon"><FileDown size={16} /></span>
          <div><strong>多格式导出</strong><span>CSV、Excel、JSON、SQL、Markdown</span></div>
        </div>
      </section>
    </div>
  );
}
