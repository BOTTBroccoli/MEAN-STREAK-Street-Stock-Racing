// Steam version. It plays only the game file it came with: Steam itself delivers updates.
const { app, BrowserWindow, Menu, protocol, session, shell } = require('electron');
const fs = require('fs'), path = require('path');

// Libraries the game normally loads from the internet, kept in the app so it also starts offline.
const LIBS = {
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': 'three.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js': 'peerjs.min.js',
};
const HOME = 'game://app/';

// A fixed address of its own, so saved settings and paint survive every update.
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function serve() {
  let html = fs.readFileSync(path.join(__dirname, 'game', 'index.html'), 'utf8');
  for (const [url, file] of Object.entries(LIBS)) html = html.split(url).join(HOME + 'lib/' + file);
  protocol.handle('game', req => {
    const p = new URL(req.url).pathname;
    if (p === '/') return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    const file = Object.values(LIBS).find(f => p === '/lib/' + f);
    if (!file) return new Response('', { status: 404 });
    return new Response(fs.readFileSync(path.join(__dirname, 'lib', file)), { headers: { 'content-type': 'text/javascript; charset=utf-8' } });
  });
}

let win;
function open() {
  serve();
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_, what, done) => done(what === 'fullscreen'));
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 640, minHeight: 480, backgroundColor: '#111111', title: 'MEAN STREAK' });
  const page = win.webContents;
  page.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  page.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) e.preventDefault(); });
  page.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && k.key === 'F11' && !k.isAutoRepeat) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL(HOME);
}

// Its own folder, so the Steam version and the GitHub Windows app never share saved data or block each other from opening.
if (!app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', path.join(app.getPath('appData'), 'MEAN STREAK Steam'));
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(open);
}
