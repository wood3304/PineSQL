'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel) => (...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('pinesql', {
  app: {
    info: invoke('app:info'),
    setTheme: invoke('app:setTheme'),
    showItemInFolder: invoke('app:showItemInFolder'),
    openDataDir: invoke('app:openDataDir'),
    onShortcut: (callback) => {
      ipcRenderer.on('app:shortcut', (_event, key) => {
        try {
          callback(key);
        } catch (_) {
          /* ignore */
        }
      });
    },
    onConnectionStatus: (callback) => {
      ipcRenderer.on('db:status', (_event, info) => {
        try {
          callback(info);
        } catch (_) {
          /* ignore */
        }
      });
    },
  },
  connections: {
    list: invoke('connections:list'),
    save: invoke('connections:save'),
    remove: invoke('connections:remove'),
    duplicate: invoke('connections:duplicate'),
    test: invoke('connections:test'),
    connect: invoke('connections:connect'),
    disconnect: invoke('connections:disconnect'),
    status: invoke('connections:status'),
  },
  db: {
    databases: invoke('db:databases'),
    tables: invoke('db:tables'),
    structure: invoke('db:structure'),
    columns: invoke('db:columns'),
    schema: invoke('db:schema'),
    use: invoke('db:use'),
  },
  query: {
    execute: invoke('query:execute'),
    cancel: invoke('query:cancel'),
  },
  history: {
    list: invoke('history:list'),
    remove: invoke('history:delete'),
    clear: invoke('history:clear'),
  },
  snippets: {
    list: invoke('snippets:list'),
    save: invoke('snippets:save'),
    remove: invoke('snippets:delete'),
  },
  settings: {
    get: invoke('settings:get'),
    update: invoke('settings:update'),
  },
  exporter: {
    save: invoke('export:save'),
  },
  clipboard: {
    writeText: invoke('clipboard:writeText'),
  },
});
