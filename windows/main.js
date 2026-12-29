const { app, BrowserWindow, Menu, net, protocol, session, shell } = require('electron');
const fs = require('fs'), path = require('path');
const { latest } = require('./update');

// Libraries the game normally loads from the internet, kept in the app so it also starts offline.
const LIBS = {
  'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js': 'three.min.js',
  'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js': 'peerjs.min.js',
};
const HOME = 'game://app/';
const WAIT = 'data:text/html,' + encodeURIComponent('<title>MEAN STREAK</title><body style="background:#111;color:#ddd;font:20px monospace;display:grid;place-items:center;height:95vh">Checking for updates...');

// A fixed address of its own, so saved settings and paint survive every update.
protocol.registerSchemesAsPrivileged([{ scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

function serve(html) {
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
async function open() {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_, what, done) => done(what === 'fullscreen'));
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 640, minHeight: 480, backgroundColor: '#111111', title: 'MEAN STREAK' });
  const page = win.webContents;
  page.setWindowOpenHandler(({ url }) => { if (/^https:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  page.on('will-navigate', (e, url) => { if (!url.startsWith(HOME)) e.preventDefault(); });
  page.on('before-input-event', (e, k) => {
    if (k.type === 'keyDown' && k.key === 'F11' && !k.isAutoRepeat) { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
  win.loadURL(WAIT);
  const game = await latest(net.fetch, path.join(__dirname, 'game', 'index.html'), path.join(app.getPath('userData'), 'game', 'index.html'));
  if (win.isDestroyed()) return;
  serve(game.html);
  win.loadURL(HOME);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(open);
}
