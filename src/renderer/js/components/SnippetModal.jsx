import { useState } from 'react';
import { Bookmark, CircleAlert } from 'lucide-react';
import { api, describeError } from '../api.js';
import { Modal, Spinner } from './ui.jsx';

export default function SnippetModal({ config, onClose, onSaved }) {
  const existing = config.snippet || null;
  const [name, setName] = useState(config.initialName || existing?.name || '');
  const [description, setDescription] = useState(config.initialDescription || existing?.description || '');
  const [sql, setSql] = useState(config.initialSql !== undefined ? config.initialSql : existing?.sql || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    if (saving) return;
    if (!name.trim()) {
      setError('请填写片段名称。');
      return;
    }
    if (!sql.trim()) {
      setError('SQL 内容不能为空。');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const saved = await api.saveSnippet({
        id: existing?.id,
        name: name.trim(),
        description: description.trim(),
        sql,
      });
      onSaved(saved, { existing: Boolean(existing), isNew: !existing });
    } catch (err) {
      setError(describeError(err).message || '保存片段失败');
      setSaving(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleSave();
  };

  return (
    <Modal
      title={existing ? '编辑 SQL 片段' : '保存 SQL 片段'}
      subtitle={existing ? '修改片段内容与说明。' : '把这段 SQL 收藏起来，之后可以在左侧「SQL 片段」中一键打开。'}
      icon={<Bookmark size={19} />}
      onClose={onClose}
      width={620}
      busy={saving}
      testId="snippet-modal"
    >
      <form className="modal-form" onSubmit={handleSubmit} data-testid="snippet-form">
        <div className="modal-body">
          {error ? (
            <div className="form-error" role="alert"><CircleAlert size={15} /><span>{error}</span></div>
          ) : null}
          <div className="form-row two">
            <div className="field">
              <label htmlFor="snippet-name">片段名称</label>
              <input
                id="snippet-name"
                className="input"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError('');
                }}
                placeholder="例如：近 30 天订单统计"
                maxLength={60}
                autoFocus
                data-testid="snippet-name-input"
              />
            </div>
            <div className="field">
              <label htmlFor="snippet-desc">说明 <span className="optional">可选</span></label>
              <input
                id="snippet-desc"
                className="input"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="这个查询用来做什么"
                maxLength={120}
                data-testid="snippet-desc-input"
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="snippet-sql">SQL 内容</label>
            <textarea
              id="snippet-sql"
              className="textarea mono snippet-textarea"
              value={sql}
              onChange={(e) => {
                setSql(e.target.value);
                setError('');
              }}
              placeholder="SELECT * FROM ..."
              spellCheck={false}
              rows={9}
              data-testid="snippet-sql-input"
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleSave();
                }
              }}
            />
            <div className="field-hint">提示：按 Ctrl + Enter 快速保存。</div>
          </div>
        </div>
        <div className="modal-footer">
          <div className="footer-spacer" />
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>取消</button>
          <button type="submit" className="btn btn-primary" disabled={saving} data-testid="snippet-save-btn">
            {saving ? <Spinner size={15} /> : null}
            {existing ? '保存修改' : '保存片段'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
