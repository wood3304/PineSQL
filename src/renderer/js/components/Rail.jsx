import { Plug, FolderTree, History, Bookmark, Settings2 } from 'lucide-react';
import { cn } from '../utils.js';

const ITEMS = [
  { key: 'connections', label: '连接管理', icon: Plug },
  { key: 'explorer', label: '对象浏览', icon: FolderTree },
  { key: 'history', label: '查询历史', icon: History },
  { key: 'snippets', label: 'SQL 片段', icon: Bookmark },
];

export default function Rail({ panel, onPanelChange, onOpenSettings, settingsOpen }) {
  return (
    <nav className="rail" aria-label="主导航">
      <div className="rail-group">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.key}
              type="button"
              className={cn('rail-btn', panel === item.key && 'active')}
              data-tip={item.label}
              aria-label={item.label}
              aria-current={panel === item.key ? 'page' : undefined}
              onClick={() => onPanelChange(item.key)}
              data-testid={`rail-${item.key}`}
            >
              <Icon size={19} strokeWidth={1.9} />
            </button>
          );
        })}
      </div>
      <div className="rail-group rail-bottom">
        <button
          type="button"
          className={cn('rail-btn', settingsOpen && 'active')}
          data-tip="设置"
          aria-label="设置"
          onClick={onOpenSettings}
          data-testid="rail-settings"
        >
          <Settings2 size={19} strokeWidth={1.9} />
        </button>
      </div>
    </nav>
  );
}
