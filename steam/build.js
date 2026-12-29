// Makes dist/<app folder>: the files to upload to Steam. Usage: node build.js [platform], default win32.
const fs = require('fs'), path = require('path');
const at = (...p) => path.join(__dirname, ...p);

(async () => {
  const { packager } = await import('@electron/packager');
  const src = at('stage');
  fs.rmSync(src, { recursive: true, force: true });
  for (const d of ['game', 'lib']) fs.mkdirSync(path.join(src, d), { recursive: true });
  fs.copyFileSync(at('main.js'), path.join(src, 'main.js'));
  const html = fs.readFileSync(at('game', 'index.html'), 'utf8');
  const ver = /id="ver">v(\d+\.\d+\.\d+)/.exec(html);
  if (!ver || !/<\/html>\s*$/i.test(html)) throw new Error('game/index.html is incomplete or has no version');
  const { name, productName, description, main } = require('./package.json');
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name, productName, version: ver[1], description, main }));
  fs.writeFileSync(path.join(src, 'game', 'index.html'), html);
  fs.copyFileSync(at('node_modules/three/build/three.min.js'), path.join(src, 'lib', 'three.min.js'));
  fs.copyFileSync(at('node_modules/peerjs/dist/peerjs.min.js'), path.join(src, 'lib', 'peerjs.min.js'));
  const [out] = await packager({
    dir: src, out: at('dist'), overwrite: true, asar: true, prune: false,
    platform: process.argv[2] || 'win32', arch: 'x64',
    electronVersion: require('./package.json').devDependencies.electron,
    name: 'MEAN STREAK', executableName: 'MEAN STREAK',
    win32metadata: { ProductName: 'MEAN STREAK', FileDescription: 'MEAN STREAK', CompanyName: '' },
  });
  // Only English is needed; the other language files are about 40 MB.
  const loc = path.join(out, 'locales');
  if (fs.existsSync(loc)) for (const f of fs.readdirSync(loc)) if (f !== 'en-US.pak') fs.rmSync(path.join(loc, f));
  // The licenses of the two libraries ask to be passed on with every copy.
  const lic = ['three', 'peerjs'].map(m => m + '\n\n' + fs.readFileSync(at('node_modules', m, 'LICENSE'), 'utf8'));
  fs.writeFileSync(path.join(out, 'LICENSES-libraries.txt'), lic.join('\n\n----\n\n'));
  console.log(out, 'v' + ver[1]);
})().catch(e => { console.error(e); process.exit(1); });
