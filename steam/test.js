// Runs the packaged Steam version: node test.js [platform] [solo|rooms]. With no part named it runs both.
// Room codes: two copies of the app and one normal browser meet in one room through the real internet service.
// ROOMS_ARGS adds browser switches, to point the test at a stand-in for that service.
const { _electron, chromium } = require('playwright-core');
const fs = require('fs'), http = require('http'), os = require('os'), path = require('path'), assert = require('assert');
const plat = process.argv[2] || 'win32', part = process.argv[3];
const exe = path.join(__dirname, 'dist', 'MEAN STREAK-' + plat + '-x64', 'MEAN STREAK' + (plat === 'win32' ? '.exe' : ''));
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-'));
const html = fs.readFileSync(path.join(__dirname, 'game', 'index.html'), 'utf8');
const VER = /id="ver">(v[\d.]+)/.exec(html)[1];
const extra = (process.env.ROOMS_ARGS || '').split('|').filter(Boolean);
// Windows picks its own renderer; forcing this software one there makes it several times slower.
const gl = plat === 'linux' ? ['--enable-unsafe-swiftshader', '--no-sandbox'] : [];
const errors = [], open = new Set();

const watch = (page, who) => page.on('pageerror', e => errors.push(who + ': ' + e));

async function openApp(data, args = []) {
  const app = await _electron.launch({ executablePath: exe, args: ['--user-data-dir=' + path.join(tmp, data), ...gl, ...args] });
  open.add(app.process());
  const page = await app.firstWindow(); watch(page, data);
  await page.waitForURL('game://app/', { timeout: 60000 });
  await page.waitForFunction(() => window.THREE && document.querySelector('#stage canvas'));
  return { app, page };
}
const note = p => p.textContent('#mpNote');
async function join(p, code) {
  await p.click('#multi'); await p.fill('#code', code); await p.click('#join');
  await p.waitForFunction(() => { const t = document.querySelector('#mpNote').textContent; return t && t !== 'Connecting…'; }, null, { timeout: 30000 });
  assert.equal(await note(p), 'Joined.');
}
const drivers = (p, n) => p.waitForFunction(n => remotes.size + 1 === n, n, { timeout: 30000 });

async function solo() {
  let { app, page } = await openApp('solo', ['--proxy-server=127.0.0.1:1']);
  assert.equal((await page.textContent('#ver')).split(' ')[0], VER);
  await page.evaluate(() => localStorage.setItem('ms-test', 'kept'));
  await page.waitForTimeout(1500); await page.screenshot({ path: path.join(shots, 'menu.png') });
  await page.click('#go'); await page.waitForTimeout(6000);
  await page.screenshot({ path: path.join(shots, 'race.png') });
  await app.close();
  ({ app, page } = await openApp('solo', ['--proxy-server=127.0.0.1:1']));
  assert.equal(await page.evaluate(() => localStorage.getItem('ms-test')), 'kept');
  await app.close();
  console.log('ok ', VER, 'starts and drives with no internet and keeps saved data');
}

async function rooms() {
  const a = await openApp('host', extra), b = await openApp('guest', extra);
  await a.page.click('#multi'); await a.page.click('#host');
  await a.page.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#roomCode').textContent), null, { timeout: 30000 })
    .catch(async e => { throw new Error('Host Room failed: ' + await note(a.page)); });
  const code = await a.page.textContent('#roomCode');
  console.log('ok  Host Room gives a 4 letter code');
  await join(b.page, code); await drivers(a.page, 2); await drivers(b.page, 2);
  console.log('ok  a second copy joins with the code');

  const web = http.createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);
  const br = await chromium.launch({ ...(plat === 'win32' ? { channel: 'msedge' } : { executablePath: process.env.CHROME }), args: [...gl, ...extra], ignoreDefaultArgs: plat === 'win32' ? ['--enable-unsafe-swiftshader'] : [] });
  const c = await br.newPage(); watch(c, 'browser');
  // the browser copy gets its two libraries from disk when the test runs without open internet
  if (extra.length) for (const [u, f] of [['**/three.min.js', 'three/build/three.min.js'], ['**/peerjs.min.js', 'peerjs/dist/peerjs.min.js']])
    await c.route(u, r => r.fulfill({ path: path.join(__dirname, 'node_modules', f), contentType: 'text/javascript' }));
  await c.goto('http://localhost:' + web.address().port + '/');
  await join(c, code); for (const p of [a.page, b.page, c]) await drivers(p, 3);
  console.log('ok  a normal browser joins the same room');

  await b.page.screenshot({ path: path.join(shots, 'room.png') });
  for (const p of [a.page, b.page, c]) await p.click('#drive');
  await a.page.evaluate(() => { raceStart(); raceButtons(); });
  for (const p of [a.page, b.page, c]) await p.waitForFunction(() => rc && rc.in && rc.phase === 2 && rc.rows.length === 3, null, { timeout: 60000 });
  console.log('ok  the host starts a race and all three are in it');
  const spot = () => a.page.evaluate(() => [...remotes.values()].map(r => [r.x, r.z]));
  const before = await spot();
  await b.page.keyboard.down('ArrowUp'); await c.keyboard.down('ArrowUp'); await a.page.waitForTimeout(12000);
  const after = await spot(), far = after.map((q, i) => Math.hypot(q[0] - before[i][0], q[1] - before[i][1]));
  await a.page.screenshot({ path: path.join(shots, 'online.png') });
  assert.equal(far.length, 2); assert(far.every(d => d > 3), 'cars did not move on the host: ' + far);
  console.log('ok  the host sees both other cars drive away');

  await a.app.close();
  for (const p of [b.page, c]) await p.waitForFunction(() => /host/.test(document.querySelector('#mpNote').textContent) && !net, null, { timeout: 30000 });
  console.log('ok  when the host leaves, the others are told');
  await b.app.close(); await br.close(); web.close();
}

(async () => {
  await Promise.all([part !== 'rooms' && solo(), part !== 'solo' && rooms()]);
  assert.deepEqual(errors, []);
  console.log('ALL OK');
  process.exit(0);
})().catch(stop);
// Left running, the app's windows would keep the test from ending.
function stop(e) { console.error(e, errors); for (const p of open) p.kill(); process.exit(1); }
setTimeout(() => stop(new Error('The test took more than 4 minutes')), 240000);
