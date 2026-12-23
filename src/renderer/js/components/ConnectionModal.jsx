import { useState } from 'react';
import {
  Plug, CircleAlert, CheckCircle2, Eye, EyeOff, ChevronDown, Wifi, ShieldCheck, Lock,
} from 'lucide-react';
import { api, describeError } from '../api.js';
import { cn, CONNECTION_COLORS } from '../utils.js';
import { Modal, Switch, Spinner } from './ui.jsx';

export default function ConnectionModal({ connection, isConnected = false, onClose, onSaved }) {
  const editing = Boolean(connection);
  const [form, setForm] = useState({
    name: connection?.name || '',
    host: connection?.host || '127.0.0.1',
    port: String(connection?.port || 3306),
    user: connection?.user || 'root',
    password: '',
    database: connection?.database || '',
    ssl: Boolean(connection?.ssl),
    color: connection?.color || 'emerald',
  });
  const [passwordTouched, setPasswordTouched] = useState(false);
  const [clearPassword, setClearPassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [advanced, setAdvanced] = useState(Boolean(connection?.ssl));
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setTestResult(null);
    setFormError('');
  };

  const validate = () => {
    if (!form.host.trim()) return '请填写数据库主机地址。';
    if (!/^\d+$/.test(String(form.port).trim())) return '端口号必须是 1 - 65535 之间的整数。';
    const port = Number(form.port);
    if (port < 1 || port > 65535) return '端口号必须是 1 - 65535 之间的整数。';
    if (!form.user.trim()) return '请填写用户名。';
    return '';
  };

  const handleTest = async () => {
    const msg = validate();
    if (msg) {
      setFormError(msg);
      setTestResult(null);
      return;
    }
    setFormError('');
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testConnection({
        id: connection?.id,
        name: form.name.trim(),
        host: form.host.trim(),
        port: Number(form.port),
        user: form.user.trim(),
        database: form.database.trim(),
        ssl: form.ssl,
        password: clearPassword ? '' : form.password,
        passwordTouched: passwordTouched || clearPassword,
      });
      setTestResult(res);
    } catch (err) {
      const d = describeError(err);
      setTestResult({ ok: false, error: d, latencyMs: 0 });
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (saving || testing) return;
    const msg = validate();
    if (msg) {
      setFormError(msg);
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        id: connection?.id,
        name: form.name.trim(),
        host: form.host.trim(),
        port: Number(form.port),
        user: form.user.trim(),
        database: form.database.trim(),
        ssl: form.ssl,
        color: form.color,
      };
      if (passwordTouched && !clearPassword) payload.password = form.password;
      if (editing && clearPassword) payload.clearPassword = true;
      const res = await api.saveConnection(payload);
      onSaved(res.connection, { wasConnected: res.wasConnected, connectAfter: !editing || res.wasConnected });
    } catch (err) {
      const d = describeError(err);
      setFormError(d.message || '保存连接失败');
      setSaving(false);
    }
  };

  const hasStoredPassword = editing && connection?.hasPassword;

  return (
    <Modal
      title={editing ? '编辑连接' : '新建连接'}
      subtitle={editing ? '修改连接参数，保存后更新这条连接。' : '填写 MySQL 服务器信息，可连接本机或远程主机；密码经 Windows 系统加密后保存在本机。'}
      icon={<Plug size={19} />}
      onClose={onClose}
      width={590}
      busy={saving}
      testId="connection-modal"
    >
      <form className="modal-form" onSubmit={handleSubmit} data-testid="connection-form" noValidate>
        <div className="modal-body">
          {formError ? (
            <div className="form-error" role="alert" data-testid="conn-form-error">
              <CircleAlert size={15} />
              <span>{formError}</span>
            </div>
          ) : null}

          <div className="field">
            <label htmlFor="conn-name">连接名称 <span className="optional">可选</span></label>
            <input
              id="conn-name"
              className="input"
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="例如：本机测试库、生产只读库"
              maxLength={60}
              autoFocus={!editing}
              data-testid="conn-name-input"
            />
            <div className="field-hint">留空时使用“主机:端口”作为名称。</div>
          </div>

          <div className="form-row host-row">
            <div className="field">
              <label htmlFor="conn-host">主机地址</label>
              <input
                id="conn-host"
                className="input mono"
                value={form.host}
                onChange={(e) => setField('host', e.target.value)}
                placeholder="127.0.0.1 或 db.example.com"
                spellCheck={false}
                data-testid="conn-host-input"
              />
              <div className="field-hint">填本机地址或远程主机名 / IP，远程需服务端允许外部连接。</div>
            </div>
            <div className="field">
              <label htmlFor="conn-port">端口</label>
              <input
                id="conn-port"
                className="input mono"
                value={form.port}
                onChange={(e) => setField('port', e.target.value.replace(/[^\d]/g, '').slice(0, 5))}
                placeholder="3306"
                inputMode="numeric"
                data-testid="conn-port-input"
              />
            </div>
          </div>

          <div className="form-row two">
            <div className="field">
              <label htmlFor="conn-user">用户名</label>
              <input
                id="conn-user"
                className="input"
                value={form.user}
                onChange={(e) => setField('user', e.target.value)}
                placeholder="root"
                spellCheck={false}
                autoComplete="off"
                data-testid="conn-user-input"
              />
            </div>
            <div className="field">
              <label htmlFor="conn-password">
                密码
                {hasStoredPassword && !clearPassword ? <span className="label-note"><Lock size={11} /> 已保存</span> : null}
              </label>
              <div className={cn('input-affix', clearPassword && 'disabled')}>
                <input
                  id="conn-password"
                  type={showPassword ? 'text' : 'password'}
                  value={clearPassword ? '' : form.password}
                  onChange={(e) => {
                    setPasswordTouched(true);
                    setField('password', e.target.value);
                  }}
                  placeholder={hasStoredPassword && !clearPassword ? '留空表示不修改密码' : '输入密码'}
                  disabled={clearPassword}
                  autoComplete="new-password"
                  data-testid="conn-password-input"
                />
                <button
                  type="button"
                  className="affix-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  disabled={clearPassword}
                  title={showPassword ? '隐藏密码' : '显示密码'}
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>
          </div>

          {hasStoredPassword ? (
            <label className="check-line">
              <input
                type="checkbox"
                checked={clearPassword}
                onChange={(e) => {
                  setClearPassword(e.target.checked);
                  setPasswordTouched(true);
                  setTestResult(null);
                }}
              />
              <span>清除已保存的密码（改用空密码连接）</span>
            </label>
          ) : null}

          <div className="field">
            <label htmlFor="conn-db">默认数据库 <span className="optional">可选</span></label>
            <input
              id="conn-db"
              className="input mono"
              value={form.database}
              onChange={(e) => setField('database', e.target.value)}
              placeholder="留空则连接后手动选择"
              spellCheck={false}
              data-testid="conn-db-input"
            />
          </div>

          <div className="field">
            <label>颜色标签</label>
            <div className="color-picker" role="radiogroup" aria-label="颜色标签">
              {CONNECTION_COLORS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  role="radio"
                  aria-checked={form.color === c.key}
                  aria-label={c.label}
                  title={c.label}
                  className={cn('color-dot', form.color === c.key && 'active')}
                  style={{ backgroundColor: c.hex }}
                  onClick={() => setField('color', c.key)}
                >
                  {form.color === c.key ? <CheckCircle2 size={14} /> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="advanced-box">
            <button type="button" className="advanced-toggle" onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced}>
              <ChevronDown size={15} className={cn('adv-chev', advanced && 'rot')} />
              <span>高级选项</span>
              <span className="adv-summary">{form.ssl ? '已启用 SSL/TLS 加密' : 'SSL/TLS 默认关闭'}</span>
            </button>
            {advanced ? (
              <div className="advanced-body">
                <label className="switch-line">
                  <div>
                    <strong>使用 SSL/TLS 加密连接</strong>
                    <span>适用于要求加密传输的 MySQL 服务；不会校验服务端证书。</span>
                  </div>
                  <Switch checked={form.ssl} onChange={(v) => setField('ssl', v)} label="SSL/TLS 加密连接" />
                </label>
              </div>
            ) : null}
          </div>

          {testResult ? (
            <div className={cn('test-result', testResult.ok ? 'ok' : 'fail')} data-testid="conn-test-result" role="status">
              <span className="test-result-icon">
                {testResult.ok ? <CheckCircle2 size={18} /> : <CircleAlert size={18} />}
              </span>
              {testResult.ok ? (
                <div>
                  <strong>连接成功</strong>
                  <span>
                    MySQL {testResult.version || '服务器'}
                    {' · '}耗时 {testResult.latencyMs} ms
                    {testResult.database ? ` · 当前数据库 ${testResult.database}` : ''}
                  </span>
                </div>
              ) : (
                <div>
                  <strong>连接失败</strong>
                  <span>{testResult.error?.message || '无法连接到服务器'}</span>
                  {testResult.error?.hint ? <em>{testResult.error.hint}</em> : null}
                </div>
              )}
            </div>
          ) : null}

          <div className="secure-note">
            <ShieldCheck size={14} />
            <span>密码不会显示在界面中，也不会以明文写入磁盘。使用 Windows 系统级加密存储（Electron safeStorage）。</span>
          </div>
        </div>

        <div className="modal-footer">
          <button
            type="button"
            className="btn btn-outline test-btn"
            onClick={handleTest}
            disabled={testing || saving}
            data-testid="conn-test-btn"
          >
            {testing ? <Spinner size={15} /> : <Wifi size={15} />}
            {testing ? '正在测试…' : '测试连接'}
          </button>
          <div className="footer-spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button type="submit" className="btn btn-primary" disabled={saving || testing} data-testid="conn-save-btn">
            {saving ? <Spinner size={15} /> : null}
            {editing ? (isConnected ? '保存并重新连接' : '保存修改') : '保存并连接'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
