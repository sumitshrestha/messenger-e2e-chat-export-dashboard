const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');

let currentRootDir = null;

function ensureCacheDir() {
    if (!currentRootDir) return;
    const cacheDir = path.join(currentRootDir, '.cache');
    try {
        if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
    } catch (e) {
        console.error('[MAIN] Failed creating cache dir:', e.message);
    }
}

function safeCacheName(fullPath) {
    const rel = path.relative(currentRootDir || fullPath, fullPath);
    return rel.replace(/[\\/:]/g, '__');
}

function getCachePathFor(fullPath) {
    const cacheDir = path.join(currentRootDir, '.cache');
    return path.join(cacheDir, safeCacheName(fullPath) + '.json');
}

function log(msg) {
    console.log('[MAIN]', msg);
}

function walk(dir, fileList = []) {
    log(`Walking: ${dir}`);
    const files = fs.readdirSync(dir, { withFileTypes: true });

    for (const file of files) {
        const fullPath = path.join(dir, file.name);
        if (file.isDirectory()) {
            // Skip caching directory; we'll prefer cached JSON via useCache anyway
            if (path.basename(fullPath) === '.cache') continue;
            walk(fullPath, fileList);
        } else {
            try {
                const stat = fs.statSync(fullPath);
                const size = stat.size;
                const ext = path.extname(file.name).toLowerCase();
                if (ext === '.json') {
                    const cachePath = currentRootDir ? getCachePathFor(fullPath) : null;
                    const useCache = cachePath && fs.existsSync(cachePath) && fs.statSync(cachePath).mtimeMs >= stat.mtimeMs;
                    const loadPath = useCache ? cachePath : fullPath;
                    const buf = fs.readFileSync(loadPath);
                    log(`${useCache ? 'Reading CACHED' : 'Reading JSON'}: ${loadPath} (${buf.length} bytes)`);
                    fileList.push({
                        name: file.name,
                        path: loadPath,
                        sourcePath: fullPath,
                        buffer: buf
                    });
                } else {
                    // Do not read media into memory now; load on demand
                    fileList.push({
                        name: file.name,
                        path: fullPath,
                        size
                    });
                }
            } catch (e) {
                console.error('[MAIN] Failed reading:', fullPath, e.message);
            }
        }
    }
    return fileList;
}

function createWindow() {
    log('Creating window');
    const win = new BrowserWindow({
        width: 1200,
        height: 800,
        backgroundColor: '#020617',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    win.loadFile('index.html');
    // DevTools disabled for production
}

ipcMain.handle('select-folder', async () => {
    log('Folder picker opened');

    const result = await dialog.showOpenDialog({
        properties: ['openDirectory']
    });

    if (result.canceled) {
        log('Folder selection cancelled');
        return null;
    }

    const rootDir = result.filePaths[0];
    currentRootDir = rootDir;
    log(`Selected folder: ${rootDir}`);
    ensureCacheDir();

    const files = walk(rootDir);

    log(`Total files loaded: ${files.length}`);
    return files;
});

function fetchText(url) {
    return new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http;
        const req = client.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
            }
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                // follow single redirect
                return resolve(fetchText(new URL(res.headers.location, url).href));
            }
            let data = '';
            res.setEncoding('utf8');
            res.on('data', chunk => data += chunk);
            res.on('end', () => resolve(data));
        });
        req.on('error', reject);
    });
}

function fetchBinary(url) {
    return new Promise((resolve, reject) => {
        const client = url.startsWith('https') ? https : http;
        const req = client.get(url, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0 Safari/537.36'
            }
        }, (res) => {
            if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
                return resolve(fetchBinary(new URL(res.headers.location, url).href));
            }
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => resolve(Buffer.concat(chunks)));
        });
        req.on('error', reject);
    });
}

function extractOG(html) {
    const getMeta = (prop) => {
        const re = new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i');
        const m = html.match(re);
        return m ? m[1] : null;
    };
    const getNameMeta = (name) => {
        const re = new RegExp(`<meta[^>]+name=["']${name}["'][^>]+content=["']([^"']+)["']`, 'i');
        const m = html.match(re);
        return m ? m[1] : null;
    };
    const title = getMeta('og:title') || getNameMeta('title') || (html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1] ?? null);
    const description = getMeta('og:description') || getNameMeta('description');
    const image = getMeta('og:image');
    const siteName = getMeta('og:site_name');
    return { title, description, image, siteName };
}

ipcMain.handle('fetch-link-preview', async (_event, url) => {
    try {
        log(`Fetching preview: ${url}`);
        const html = await fetchText(url);
        const og = extractOG(html);
        let imageDataUrl = null;
        if (og.image) {
            try {
                const imgBuf = await fetchBinary(og.image);
                const mime = og.image.match(/\.png$/i) ? 'image/png' : og.image.match(/\.webp$/i) ? 'image/webp' : 'image/jpeg';
                imageDataUrl = `data:${mime};base64,${imgBuf.toString('base64')}`;
            } catch (e) {
                console.error('[MAIN] Image fetch failed:', e.message);
            }
        }
        return { url, title: og.title, description: og.description, imageDataUrl, siteName: og.siteName };
    } catch (e) {
        console.error('[MAIN] Preview fetch failed:', e.message);
        return { url, error: e.message };
    }
});

ipcMain.handle('read-file', async (_event, filePath) => {
    try {
        const buf = await fs.promises.readFile(filePath);
        return Uint8Array.from(buf);
    } catch (e) {
        console.error('[MAIN] read-file failed:', filePath, e.message);
        throw e;
    }
});

ipcMain.handle('write-cache', async (_event, payload) => {
    try {
        const { sourcePath, processedText, summary } = payload || {};
        if (!sourcePath || !processedText || !currentRootDir) return false;
        ensureCacheDir();
        const cachePath = getCachePathFor(sourcePath);
        await fs.promises.writeFile(cachePath, processedText, 'utf8');
        // Update index
        const indexPath = path.join(currentRootDir, '.cache', 'index.json');
        let index = [];
        try {
            const raw = await fs.promises.readFile(indexPath, 'utf8');
            index = JSON.parse(raw);
        } catch {}
        const key = safeCacheName(sourcePath);
        const entry = { key, sourcePath, cachePath, participants: summary?.participants || [], threadName: summary?.threadName || '', lastTimestamp: summary?.lastTimestamp || 0 };
        const existingIdx = index.findIndex(i => i.key === key);
        if (existingIdx >= 0) index[existingIdx] = entry; else index.push(entry);
        await fs.promises.writeFile(indexPath, JSON.stringify(index, null, 2), 'utf8');
        log(`Cached processed chat: ${cachePath}`);
        return true;
    } catch (e) {
        console.error('[MAIN] write-cache failed:', e.message);
        return false;
    }
});

ipcMain.handle('get-cache-index', async () => {
    try {
        if (!currentRootDir) return [];
        const indexPath = path.join(currentRootDir, '.cache', 'index.json');
        const raw = await fs.promises.readFile(indexPath, 'utf8');
        const idx = JSON.parse(raw);
        return Array.isArray(idx) ? idx : [];
    } catch {
        return [];
    }
});

app.whenReady().then(createWindow);
