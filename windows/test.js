// Runs the packaged app: node test.js [platform]. The app in dist must be built from an OLD game (see OLD below).
const { _electron } = require('playwright-core');
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { latest } = require('./update');
const plat = process.argv[2] || 'win32', OLD = 'v0.1.0';
const exe = path.join(__dirname, 'dist', 'MEAN STREAK-' + plat + '-x64', 'MEAN STREAK' + (plat === 'win32' ? '.exe' : ''));
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ms-'));

async function run(data, offline, fn) {
  const args = ['--user-data-dir=' + path.join(tmp, data), '--enable-unsafe-swiftshader'];
  if (plat === 'linux') args.push('--no-sandbox');
  if (offline) args.push('--proxy-server=127.0.0.1:1');
  const app = await _electron.launch({ executablePath: exe, args });
  const page = await app.firstWindow(), errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.waitForURL('game://app/', { timeout: 60000 });
  await page.waitForFunction(() => window.THREE && document.querySelector('#stage canvas'));
  const ver = (await page.textContent('#ver')).split(' ')[0];
  await fn(page, ver, app);
  assert.deepEqual(errors, []);
  await app.close();
}

(async () => {
  // broken or older files on GitHub are ignored
  const g = v => `<div id="ver">${v} beta</div></html>\n`, f = path.join(tmp, 'b.html'), s = path.join(tmp, 'x', 's.html');
  fs.writeFileSync(f, g('v0.17.1'));
  const get = (t, ok = true) => async () => ({ ok, text: async () => t });
  const v = async (...a) => (await latest(get(...a), f, s)).v.join('.');
  assert.equal(await v(g('v0.17.0')), '0.17.1');
  assert.equal(await v(g('v0.18.0').slice(0, -5)), '0.17.1');
  assert.equal(await v('Not found', false), '0.17.1');
  assert.equal(await v(g('v0.18.0')), '0.18.0');
  assert.equal(await v('x', false), '0.18.0');
  fs.writeFileSync(f, g('v0.19.0'));
  assert.equal(await v('x', false), '0.19.0');
  console.log('ok  broken and older files are ignored');

  await run('a', true, async (p, ver) => { assert.equal(ver, OLD); console.log('ok  first start with no internet plays the built-in', ver); });
  let live;
  await run('a', false, async (p, ver) => {
    live = ver; assert.notEqual(ver, OLD); console.log('ok  start with internet updated', OLD, 'to', ver);
    await p.evaluate(() => localStorage.setItem('ms-test', 'kept'));
  });
  await run('a', true, async (p, ver, app) => {
    assert.equal(ver, live); assert.equal(await p.evaluate(() => localStorage.getItem('ms-test')), 'kept');
    console.log('ok  next start with no internet still plays', ver, 'with saved data kept');
    await p.waitForTimeout(1500); await p.screenshot({ path: path.join(shots, 'menu.png') });
    const pads = await p.evaluate(() => Array.isArray([...navigator.getGamepads()])); assert(pads);
    await p.evaluate(() => loadPeer()); assert(await p.evaluate(() => !!window.Peer)); console.log('ok  online library loads from the app');
    await p.click('#go'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(9000);
    await p.screenshot({ path: path.join(shots, 'race.png') });
    if (process.env.AFTER_RACE) require('child_process').execSync(process.env.AFTER_RACE, { stdio: 'inherit' });
    if (plat === 'linux') return; // the test screen here has no window manager, so no full screen
    // sent through the window: keys from the test tool itself skip the app's own F11 handling
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.sendInputEvent({ type: 'keyDown', keyCode: 'F11' }));
    await p.waitForTimeout(1500);
    assert(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen())); console.log('ok  F11 full screen');
  });
  console.log('ALL OK');
})().catch(e => { console.error(e); process.exit(1); });
