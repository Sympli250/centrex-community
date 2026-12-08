const {contextBridge, ipcRenderer} = require('electron');
const call = ch => (...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('cx', {
  init: call('init'), local: call('local'), download: call('download'), cancel: call('cancel'), remove: call('delete'), addUrl: call('add-url'),
  load: call('load'), unload: call('unload'), settings: call('settings'), openModels: call('open-models'), openUrl: call('open-url'),
  on: (ch, fn) => { if (['dl', 'srv', 'logs'].includes(ch)) ipcRenderer.on(ch, (e, d) => fn(d)); },
});
