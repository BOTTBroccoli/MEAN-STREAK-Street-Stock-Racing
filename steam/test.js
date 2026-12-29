// Runs the packaged Steam version: node test.js [platform] [solo|rooms|browser]. With no part named it runs all three.
// Room codes go through the real internet service.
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
// Presses a button from inside the page: a real click waits for smooth drawing, which a machine without a graphics card lacks.
const press = (p, sel) => p.evaluate(s => document.querySelector(s).click(), sel);
const note = p => p.textContent('#mpNote');
async function join(p, code) {
  await press(p, '#multi'); await p.evaluate(c => { document.querySelector('#code').value = c; }, code); await press(p, '#join');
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

// A host in the Steam version and one guest: a second copy of it, or the browser version in a normal browser.
// One guest at a time, because three games at once are too much for GitHub's test machine.
async function rooms(browser) {
  const a = await openApp(browser ? 'host-b' : 'host', extra);
  await a.page.click('#multi'); await a.page.click('#host');
  await a.page.waitForFunction(() => /^[A-Z]{4}$/.test(document.querySelector('#roomCode').textContent), null, { timeout: 30000 })
    .catch(async () => { throw new Error('Host Room failed: ' + await note(a.page)); });
  const code = await a.page.textContent('#roomCode'), who = browser ? 'browser' : 'second copy';
  let b, close;
  if (browser) {
    const web = http.createServer((_, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(html); }).listen(0);
    const br = await chromium.launch({ ...(plat === 'win32' ? { channel: 'msedge' } : { executablePath: process.env.CHROME }), args: [...gl, ...extra], ignoreDefaultArgs: plat === 'win32' ? ['--enable-unsafe-swiftshader'] : [] });
    b = await br.newPage(); watch(b, who);
    // the browser copy gets its two libraries from disk when the test runs without open internet
    if (extra.length) for (const [u, f] of [['**/three.min.js', 'three/build/three.min.js'], ['**/peerjs.min.js', 'peerjs/dist/peerjs.min.js']])
      await b.route(u, r => r.fulfill({ path: path.join(__dirname, 'node_modules', f), contentType: 'text/javascript' }));
    await b.goto('http://localhost:' + web.address().port + '/');
    close = async () => { await br.close(); web.close(); };
  } else { const g = await openApp('guest', extra); b = g.page; close = () => g.app.close(); }
  await join(b, code); await drivers(a.page, 2); await drivers(b, 2);
  await b.screenshot({ path: path.join(shots, 'room-' + who + '.png') });
  console.log('ok ', who + ': joins with the 4 letter code');

  for (const p of [a.page, b]) await press(p, '#drive');
  // the race takes only the drivers who are already out on the track
  await a.page.waitForFunction(() => [...remotes.values()][0].driving, null, { timeout: 30000 });
  await a.page.evaluate(() => { raceStart(); raceButtons(); });
  for (const p of [a.page, b]) await p.waitForFunction(() => rc && rc.in && rc.phase === 2 && rc.rows.length === 2, null, { timeout: 60000 });
  console.log('ok ', who + ': the host starts a race and both are in it');
  const spot = () => a.page.evaluate(() => { const r = [...remotes.values()][0]; return [r.x, r.z]; });
  const p0 = await spot(); await b.keyboard.down('ArrowUp'); await a.page.waitForTimeout(12000); const p1 = await spot();
  await a.page.screenshot({ path: path.join(shots, 'online-' + who + '.png') });
  assert(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 3, 'the guest car did not move on the host');
  console.log('ok ', who + ': the host sees the other car drive away');

  await a.app.close();
  await b.waitForFunction(() => /host/.test(document.querySelector('#mpNote').textContent) && !net, null, { timeout: 30000 });
  console.log('ok ', who + ': is told when the host leaves');
  await close();
}

(async () => {
  for (const [name, run] of [['solo', solo], ['rooms', () => rooms(false)], ['browser', () => rooms(true)]]) if (!part || part === name) await run();
  assert.deepEqual(errors, []);
  console.log('ALL OK');
  process.exit(0);
})().catch(stop);
// Left running, the app's windows would keep the test from ending.
function stop(e) { console.error(e, errors); for (const p of open) p.kill(); process.exit(1); }
setTimeout(() => stop(new Error('The test took more than 4 minutes')), 240000);
