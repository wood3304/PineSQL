import {
  SlidersHorizontal, Sun, Moon, Monitor, WrapText, Rows3, Database, ShieldCheck, FolderOpen,
  CheckCircle2, CircleAlert, Type,
} from 'lucide-react';
import { api, describeError } from '../api.js';
import { BrandMark, Modal, Segmented, Switch } from './ui.jsx';

function Row({ icon: Icon, title, desc, children }) {
  return (
    <div className="setting-row">
      <div className="setting-row-main">
        <span className="setting-row-icon"><Icon size={16} /></span>
        <div>
          <div className="setting-row-title">{title}</div>
          {desc ? <div className="setting-row-desc">{desc}</div> : null}
        </div>
      </div>
      <div className="setting-row-control">{children}</div>
    </div>
  );
}

export default function SettingsModal({ settings, appInfo, onUpdate, onClose, onToast }) {
  const encryptionOn = Boolean(appInfo && appInfo.encryptionAvailable);

  const openDataDir = async () => {
    try {
      await api.openDataDir();
    } catch (err) {
      onToast('无法打开数据目录', { type: 'error', detail: describeError(err).message });
    }
  };

  return (
    <Modal
      title="设置"
      subtitle="调整外观、编辑器与查询偏好，所有修改会立即生效。"
      icon={<SlidersHorizontal size={19} />}
      onClose={onClose}
      width={660}
      testId="settings-modal"
    >
      <div className="modal-body settings-body">
        <div className="settings-section-label">外观</div>
        <div className="setting-card">
          <Row icon={Sun} title="界面主题" desc="浅色适合白天，深色适合长时间编写 SQL。">
            <Segmented
              options={[
                { value: 'light', label: '浅色', icon: Sun },
                { value: 'dark', label: '深色', icon: Moon },
                { value: 'system', label: '跟随系统', icon: Monitor },
              ]}
              value={settings.theme}
              onChange={(v) => onUpdate({ theme: v })}
            />
          </Row>
        </div>

        <div className="settings-section-label">SQL 编辑器</div>
        <div className="setting-card">
          <Row icon={Type} title="字体大小" desc="编辑器区域的等宽字体大小。">
            <select
              className="select settings-select"
              value={settings.editorFontSize}
              onChange={(e) => onUpdate({ editorFontSize: Number(e.target.value) })}
              data-testid="setting-font-size"
            >
              {[12, 13, 14, 15, 16, 18, 20].map((n) => (
                <option key={n} value={n}>{n} px</option>
              ))}
            </select>
          </Row>
          <Row icon={WrapText} title="自动换行" desc="长 SQL 在编辑器宽度内折行显示，避免横向滚动。">
            <Switch
              checked={Boolean(settings.editorWordWrap)}
              onChange={(v) => onUpdate({ editorWordWrap: v })}
              label="自动换行"
            />
          </Row>
        </div>

        <div className="settings-section-label">查询与对象浏览</div>
        <div className="setting-card">
          <Row icon={Rows3} title="结果展示上限" desc="超过上限的行仍会随导出一起写入文件，仅界面展示与排序受限。">
            <select
              className="select settings-select"
              value={settings.maxRows}
              onChange={(e) => onUpdate({ maxRows: Number(e.target.value) })}
              data-testid="setting-max-rows"
            >
              {[500, 1000, 2000, 5000, 10000].map((n) => (
                <option key={n} value={n}>{n.toLocaleString('zh-CN')} 行</option>
              ))}
            </select>
          </Row>
          <Row icon={Database} title="显示系统数据库" desc="在对象浏览和数据库下拉框中展示 information_schema、mysql、performance_schema、sys。">
            <Switch
              checked={Boolean(settings.showSystemDbs)}
              onChange={(v) => onUpdate({ showSystemDbs: v })}
              label="显示系统数据库"
            />
          </Row>
        </div>

        <div className="settings-section-label">数据与安全</div>
        <div className="setting-card">
          <div className="setting-info-block">
            <div className="setting-info-top">
              <span className={encryptionOn ? 'sec-chip ok' : 'sec-chip warn'}>
                {encryptionOn ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}
                {encryptionOn ? '系统加密已启用' : '系统加密不可用'}
              </span>
              <span className="setting-info-title">凭据保护</span>
            </div>
            <p>
              {encryptionOn
                ? '连接密码通过 Windows 系统级加密（Electron safeStorage / DPAPI）加密后保存在本机，界面与日志中不会显示明文密码，也不会上传到任何服务器。'
                : '当前系统无法使用安全存储，密码仅以可逆编码（Base64）形式保存，并未真正加密。建议修复系统凭据服务后再保存敏感连接。'}
            </p>
          </div>
          <div className="setting-data-path">
            <div className="setting-data-path-text">
              <span className="setting-data-path-label">数据保存目录</span>
              <code title={appInfo?.dataFile || ''}>{appInfo?.dataDir || '—'}</code>
            </div>
            <button type="button" className="btn btn-outline btn-sm" onClick={openDataDir}>
              <FolderOpen size={14} /> 打开目录
            </button>
          </div>
        </div>

        <div className="settings-about">
          <BrandMark size={30} />
          <div className="settings-about-main">
            <div className="settings-about-title">PineSQL <span>v{appInfo?.version || '1.0.0'}</span></div>
            <div className="settings-about-sub">简洁、专注的 Windows MySQL 桌面连接工具 · 基于 Electron 与 mysql2</div>
          </div>
        </div>
      </div>
      <div className="modal-footer">
        <div className="footer-spacer" />
        <button type="button" className="btn btn-primary" onClick={onClose} data-testid="settings-close-btn">完成</button>
      </div>
    </Modal>
  );
}
