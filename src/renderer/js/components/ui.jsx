import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X, CheckCircle2, CircleAlert, Info, AlertTriangle, LoaderCircle, Trash2, TriangleAlert,
} from 'lucide-react';
import { cn } from '../utils.js';

export function BrandMark({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="pinesql-logo-grad" x1="4" y1="2" x2="27" y2="30" gradientUnits="userSpaceOnUse">
          <stop stopColor="#43d39e" />
          <stop offset="1" stopColor="#0d7a59" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill="url(#pinesql-logo-grad)" />
      <ellipse cx="16" cy="10.2" rx="8.2" ry="3.5" fill="#ffffff" />
      <path d="M7.8 10.2v5.2c0 1.93 3.67 3.5 8.2 3.5s8.2-1.57 8.2-3.5v-5.2c0 1.93-3.67 3.5-8.2 3.5s-8.2-1.57-8.2-3.5Z" fill="#d9f7ea" />
      <path d="M7.8 15.6v5.2c0 1.93 3.67 3.5 8.2 3.5s8.2-1.57 8.2-3.5v-5.2c0 1.93-3.67 3.5-8.2 3.5s-8.2-1.57-8.2-3.5Z" fill="#a9edd2" />
      <circle cx="24.4" cy="22.2" r="3.5" fill="#fbbf24" stroke="#0f1a16" strokeWidth="1.5" />
    </svg>
  );
}

export function Modal({ title, subtitle, icon, onClose, children, width = 560, className = '', busy = false, testId }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [busy, onClose]);

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className={cn('modal', className)}
        style={{ width }}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
      >
        <div className="modal-head">
          {icon ? <div className="modal-head-icon">{icon}</div> : null}
          <div className="modal-head-text">
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          <button type="button" className="icon-btn modal-close" onClick={onClose} disabled={busy} aria-label="关闭" title="关闭">
            <X size={17} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

export function ContextMenu({ menu, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -9999, top: -9999 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(menu.x, window.innerWidth - rect.width - pad));
    const top = menu.y + rect.height > window.innerHeight - pad ? Math.max(pad, menu.y - rect.height) : menu.y;
    setPos({ left, top });
  }, [menu]);

  useEffect(() => {
    const onDown = (e) => {
      if (ref.current && ref.current.contains(e.target)) return;
      onClose();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    const onOther = () => onClose();
    window.addEventListener('mousedown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onOther);
    window.addEventListener('resize', onOther);
    document.addEventListener('scroll', onOther, true);
    return () => {
      window.removeEventListener('mousedown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onOther);
      window.removeEventListener('resize', onOther);
      document.removeEventListener('scroll', onOther, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className="ctx-menu"
      style={{ left: pos.left, top: pos.top }}
      role="menu"
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item, idx) => {
        if (item.divider) return <div key={`d-${idx}`} className="ctx-divider" />;
        const Icon = item.icon;
        return (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            className={cn('ctx-item', item.danger && 'danger', item.disabled && 'disabled')}
            disabled={item.disabled}
            data-testid={item.testId}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick && item.onClick();
            }}
          >
            {Icon ? <Icon size={15} /> : <span className="ctx-icon-placeholder" />}
            <span className="ctx-label">{item.label}</span>
            {item.hint ? <span className="ctx-hint">{item.hint}</span> : null}
          </button>
        );
      })}
    </div>,
    document.body
  );
}

const TOAST_ICONS = {
  success: CheckCircle2,
  error: CircleAlert,
  warning: AlertTriangle,
  info: Info,
};

export function Toasts({ toasts, onDismiss }) {
  return createPortal(
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => {
        const Icon = TOAST_ICONS[t.type] || Info;
        return (
          <div key={t.id} className={cn('toast', `toast-${t.type || 'info'}`)} data-testid="toast">
            <div className="toast-icon">
              <Icon size={18} />
            </div>
            <div className="toast-main">
              <div className="toast-title">{t.message}</div>
              {t.detail ? <div className="toast-detail">{t.detail}</div> : null}
              {t.hint ? <div className="toast-hint">{t.hint}</div> : null}
            </div>
            {t.action ? (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  try {
                    t.action.onClick && t.action.onClick();
                  } finally {
                    onDismiss(t.id);
                  }
                }}
              >
                {t.action.label}
              </button>
            ) : null}
            <button type="button" className="toast-close" onClick={() => onDismiss(t.id)} aria-label="关闭提示">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>,
    document.body
  );
}

export function ConfirmModal({ config, onClose }) {
  const [busy, setBusy] = useState(false);
  const danger = Boolean(config.danger);
  const iconNode =
    config.icon === 'trash' ? <Trash2 size={19} /> : danger ? <TriangleAlert size={19} /> : <Info size={19} />;

  const handleConfirm = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (config.onConfirm) await config.onConfirm();
      onClose();
    } catch (_) {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={config.title || '确认操作'}
      icon={iconNode}
      onClose={config.onCancel || onClose}
      width={config.width || 430}
      busy={busy}
      className={cn('confirm-modal', danger && 'danger')}
      testId="confirm-modal"
    >
      <div className="confirm-body">
        <p className="confirm-message">{config.message}</p>
        {config.detail ? <div className="confirm-detail">{config.detail}</div> : null}
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-ghost" onClick={config.onCancel || onClose} disabled={busy}>
          {config.cancelLabel || '取消'}
        </button>
        <button
          type="button"
          className={cn('btn', danger ? 'btn-danger' : 'btn-primary')}
          onClick={handleConfirm}
          disabled={busy}
          data-testid="confirm-ok"
        >
          {busy ? <LoaderCircle size={15} className="spin" /> : null}
          {config.confirmLabel || '确定'}
        </button>
      </div>
    </Modal>
  );
}

export function Switch({ checked, onChange, disabled = false, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={cn('switch', checked && 'on')}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="switch-thumb" />
    </button>
  );
}

export function Segmented({ options, value, onChange, size = 'md' }) {
  return (
    <div className={cn('segmented', size === 'sm' && 'sm')} role="tablist">
      {options.map((opt) => {
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={value === opt.value}
            className={cn('segmented-item', value === opt.value && 'active')}
            onClick={() => onChange(opt.value)}
          >
            {Icon ? <Icon size={14} /> : null}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Kbd({ children }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function Spinner({ size = 16, className = '' }) {
  return <LoaderCircle size={size} className={cn('spin', className)} />;
}
