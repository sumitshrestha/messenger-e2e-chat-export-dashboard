const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('messengerAPI', {
    selectFolder: () => ipcRenderer.invoke('select-folder'),
    fetchLinkPreview: (url) => ipcRenderer.invoke('fetch-link-preview', url),
    readFile: (path) => ipcRenderer.invoke('read-file', path),
    writeCache: (sourcePath, processedText, summary) => ipcRenderer.invoke('write-cache', { sourcePath, processedText, summary }),
    getCacheIndex: () => ipcRenderer.invoke('get-cache-index')
});
