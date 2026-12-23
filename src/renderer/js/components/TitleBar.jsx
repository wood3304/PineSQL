import { Moon, Sun, Wifi, WifiOff } from 'lucide-react';
import { BrandMark } from './ui.jsx';
import { cn } from '../utils.js';

export default function TitleBar({ resolvedTheme, onToggleTheme, connectedCount, onOpenSettings }) {
  const isDark = resolvedTheme === 'dark';
  return (
    <header className="titlebar">
      <div className="titlebar-brand">
        <BrandMark size={24} />
        <span className="titlebar-name">PineSQL</span>
        <span className="titlebar-divider" />
        <span className="titlebar-tagline">MySQL 工作台</span>
      </div>
      <div className="titlebar-right">
        <div className={cn('titlebar-status', connectedCount > 0 && 'online')} title={connectedCount > 0 ? `${connectedCount} 个连接在线` : '当前没有在线连接'}>
          {connectedCount > 0 ? <Wifi size={13} /> : <WifiOff size={13} />}
          <span>{connectedCount > 0 ? `${connectedCount} 个连接在线` : '未连接'}</span>
        </div>
        <button
          type="button"
          className="titlebar-icon-btn"
          onClick={onToggleTheme}
          title={isDark ? '切换到浅色主题' : '切换到深色主题'}
          aria-label="切换主题"
          data-testid="theme-toggle"
        >
          {isDark ? <Sun size={16} /> : <Moon size={16} />}
        </button>
        <button
          type="button"
          className="titlebar-icon-btn"
          onClick={onOpenSettings}
          title="设置"
          aria-label="设置"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1.08-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>
    </header>
  );
}
