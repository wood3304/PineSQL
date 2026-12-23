import { Home, SquareTerminal, Columns3, X, Plus } from 'lucide-react';
import { cn } from '../utils.js';

export default function TabBar({ tabs, activeTabId, onSelect, onClose, onNewQuery }) {
  const isDirty = (tab) => tab.type === 'query' && tab.sql.trim() && tab.sql !== (tab.savedSql || '');

  return (
    <div className="tabbar" role="tablist" aria-label="工作区标签页">
      <div className="tabbar-scroll">
        {tabs.map((tab) => {
          const active = tab.id === activeTabId;
          const dirty = isDirty(tab);
          const Icon = tab.type === 'welcome' ? Home : tab.type === 'structure' ? Columns3 : SquareTerminal;
          return (
            <div
              key={tab.id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              className={cn('tab', active && 'active', `tab-${tab.type}`)}
              onClick={() => onSelect(tab.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelect(tab.id);
              }}
              onAuxClick={(e) => {
                if (e.button === 1 && tab.type !== 'welcome') {
                  e.preventDefault();
                  onClose(tab.id);
                }
              }}
              title={tab.type === 'query' ? `${tab.title}${dirty ? ' · 有未保存为片段的内容' : ''}（点击切换，Ctrl+W 关闭）` : tab.title}
              data-testid={tab.type === 'welcome' ? 'tab-welcome' : tab.type === 'query' ? 'tab-query' : 'tab-structure'}
              data-tab-id={tab.id}
              data-tab-title={tab.title}
            >
              <Icon size={15} className="tab-icon" />
              <span className="tab-title">{tab.title}</span>
              {dirty ? <span className="tab-dirty" title="尚未保存为 SQL 片段" /> : null}
              {tab.type !== 'welcome' ? (
                <button
                  type="button"
                  className="tab-close"
                  aria-label={`关闭 ${tab.title}`}
                  title="关闭标签页 (Ctrl+W)"
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose(tab.id);
                  }}
                  data-testid="tab-close"
                >
                  <X size={13} />
                </button>
              ) : null}
            </div>
          );
        })}
        <button type="button" className="tab-add" onClick={onNewQuery} title="新建查询 (Ctrl+N)" aria-label="新建查询" data-testid="tab-add">
          <Plus size={16} />
        </button>
      </div>
      <div className="tabbar-hint">
        <span><kbd>Ctrl</kbd><kbd>N</kbd> 新建查询</span>
      </div>
    </div>
  );
}
