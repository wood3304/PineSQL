import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, Compartment } from '@codemirror/state';
import {
  EditorView, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection,
  dropCursor, rectangularSelection, crosshairCursor, highlightSpecialChars, placeholder as cmPlaceholder,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { sql, MySQL } from '@codemirror/lang-sql';
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
  bracketMatching, indentOnInput, syntaxHighlighting, HighlightStyle, indentUnit, foldGutter, foldKeymap,
} from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import { findCurrentStatement } from '../../shared/sql-utils.js';

const highlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.definitionKeyword], color: 'var(--sql-keyword)', fontWeight: '600' },
  { tag: [t.string, t.special(t.string), t.character], color: 'var(--sql-string)' },
  { tag: [t.number, t.integer, t.float], color: 'var(--sql-number)' },
  { tag: [t.bool, t.null, t.atom], color: 'var(--sql-number)', fontWeight: '600' },
  { tag: [t.comment, t.lineComment, t.blockComment], color: 'var(--sql-comment)', fontStyle: 'italic' },
  { tag: [t.typeName, t.standard(t.typeName), t.className], color: 'var(--sql-type)' },
  { tag: [t.variableName, t.propertyName, t.attributeName, t.labelName], color: 'var(--sql-var)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--sql-fn)' },
  { tag: [t.operator, t.punctuation, t.separator, t.bracket], color: 'var(--sql-operator)' },
  { tag: t.invalid, color: 'var(--danger)' },
]);

const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--code-bg)',
    color: 'var(--text)',
    fontSize: 'var(--editor-font-size, 14px)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-mono)', lineHeight: '1.65', overflow: 'auto' },
  '.cm-content': { padding: '12px 0 32px', caretColor: 'var(--accent)' },
  '.cm-line': { padding: '0 18px 0 8px' },
  '.cm-gutters': { backgroundColor: 'var(--code-bg)', color: 'var(--text-3)', border: 'none', paddingRight: '4px' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 16px', minWidth: '40px', fontSize: '0.86em' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--accent-text)', fontWeight: '600' },
  '.cm-activeLine': { backgroundColor: 'var(--accent-softer)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground, .cm-content ::selection': {
    backgroundColor: 'var(--grid-select) !important',
  },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
    backgroundColor: 'var(--accent-soft)', outline: '1px solid var(--accent)', borderRadius: '2px',
  },
  '.cm-selectionMatch': { backgroundColor: 'var(--accent-soft)' },
  '.cm-foldGutter .cm-gutterElement': { color: 'var(--text-3)', padding: '0 2px', cursor: 'pointer' },
  '.cm-tooltip': {
    backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '10px',
    boxShadow: 'var(--shadow-md)', overflow: 'hidden', color: 'var(--text)',
  },
  '.cm-tooltip-autocomplete > ul': {
    fontFamily: 'var(--font-mono)', fontSize: '12.5px', maxHeight: '270px', minWidth: '240px', padding: '4px',
  },
  '.cm-tooltip-autocomplete > ul > li': {
    padding: '5px 8px', display: 'flex', alignItems: 'center', gap: '7px', borderRadius: '6px', lineHeight: '1.5',
  },
  '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
    backgroundColor: 'var(--accent-soft)', color: 'var(--text)',
  },
  '.cm-completionIcon': { opacity: '0.65', paddingRight: '2px' },
  '.cm-completionDetail': { marginLeft: 'auto', paddingLeft: '14px', color: 'var(--text-3)', fontStyle: 'normal', fontSize: '11px' },
  '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--accent-text)', fontWeight: '700' },
  '.cm-panels': { backgroundColor: 'var(--bg-subtle)', color: 'var(--text)', borderColor: 'var(--border)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
  '.cm-search': { fontFamily: 'var(--font-ui)', padding: '8px 10px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
  '.cm-search input, .cm-search button': {
    fontFamily: 'var(--font-ui)', fontSize: '12px', padding: '4px 8px', borderRadius: '6px',
    border: '1px solid var(--border)', backgroundColor: 'var(--bg-panel)', color: 'var(--text)',
  },
  '.cm-search label': { fontSize: '12px', color: 'var(--text-2)', display: 'inline-flex', alignItems: 'center', gap: '4px' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--bg-panel)', color: 'var(--text)' },
  '.cm-placeholder': { color: 'var(--text-3)', fontStyle: 'normal' },
}, { dark: false });

function makeSqlSupport(schema) {
  return sql({ dialect: MySQL, schema: schema || {}, upperCaseKeywords: true });
}

const SqlEditor = forwardRef(function SqlEditor(
  { value, onChange, onRun, onCursor, schema, fontSize = 14, wordWrap = false, placeholder = '' },
  ref
) {
  const hostRef = useRef(null);
  const viewRef = useRef(null);
  const cbRef = useRef({});
  cbRef.current = { onChange, onRun, onCursor };
  const valueRef = useRef(value ?? '');
  valueRef.current = value ?? '';
  const sqlCompartment = useRef(new Compartment());
  const wrapCompartment = useRef(new Compartment());
  const schemaRef = useRef(schema);
  schemaRef.current = schema;

  useImperativeHandle(ref, () => ({
    focus: () => viewRef.current && viewRef.current.focus(),
    getExecutableSql: () => {
      const view = viewRef.current;
      if (!view) return '';
      const state = view.state;
      const sel = state.selection.main;
      if (!sel.empty) {
        const text = state.sliceDoc(sel.from, sel.to).trim();
        if (text) return text;
      }
      const found = findCurrentStatement(state.doc.toString(), sel.head);
      return found && found.text ? found.text.trim() : '';
    },
    getSelectionText: () => {
      const view = viewRef.current;
      if (!view) return '';
      const sel = view.state.selection.main;
      return sel.empty ? '' : view.state.sliceDoc(sel.from, sel.to);
    },
    replaceAll: (text) => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: text.length } });
      view.focus();
    },
    focusLine: () => viewRef.current && viewRef.current.focus(),
  }));

  useEffect(() => {
    if (!hostRef.current) return undefined;
    const run = () => {
      if (cbRef.current.onRun) cbRef.current.onRun();
    };

    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        const text = update.state.doc.toString();
        if (cbRef.current.onChange) cbRef.current.onChange(text);
      }
      if (update.docChanged || update.selectionSet) {
        const state = update.state;
        const head = state.selection.main.head;
        const line = state.doc.lineAt(head);
        const sel = state.selection.main;
        if (cbRef.current.onCursor) {
          cbRef.current.onCursor({
            line: line.number,
            col: head - line.from + 1,
            selected: sel.to - sel.from,
            total: state.doc.length,
          });
        }
      }
    });

    const state = EditorState.create({
      doc: valueRef.current || '',
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        highlightSpecialChars(),
        history(),
        foldGutter(),
        drawSelection(),
        dropCursor(),
        EditorState.allowMultipleSelections.of(true),
        indentOnInput(),
        indentUnit.of('  '),
        bracketMatching(),
        closeBrackets(),
        autocompletion({ activateOnTyping: true, icons: true, maxRenderedOptions: 60 }),
        rectangularSelection(),
        crosshairCursor(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        EditorState.tabSize.of(2),
        keymap.of([
          { key: 'Mod-Enter', run: () => { run(); return true; } },
          { key: 'Shift-Enter', run: () => { run(); return true; } },
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
          indentWithTab,
        ]),
        sqlCompartment.current.of(makeSqlSupport(schemaRef.current)),
        wrapCompartment.current.of(wordWrap ? EditorView.lineWrapping : []),
        syntaxHighlighting(highlightStyle),
        editorTheme,
        updateListener,
        cmPlaceholder(placeholder || ''),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // 编辑器实例按标签页 key 重建，仅在挂载时创建一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 外部更新内容（格式化、载入片段等）
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const next = value ?? '';
    const current = view.state.doc.toString();
    if (next !== current) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: next } });
    }
  }, [value]);

  // 数据库结构变化时刷新 SQL 补全
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: sqlCompartment.current.reconfigure(makeSqlSupport(schema)) });
  }, [schema]);

  // 自动换行开关
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({ effects: wrapCompartment.current.reconfigure(wordWrap ? EditorView.lineWrapping : []) });
  }, [wordWrap]);

  return (
    <div
      className="sql-editor-host"
      ref={hostRef}
      style={{ '--editor-font-size': `${fontSize}px` }}
      data-testid="sql-editor"
    />
  );
});

export default SqlEditor;
