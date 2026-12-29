// Makes dist/<app folder>. Usage: node build.js [platform], default win32.
const fs = require('fs'), path = require('path');
const at = (...p) => path.join(__dirname, ...p);

(async () => {
  const { packager } = await import('@electron/packager');
  const src = at('stage');
  fs.rmSync(src, { recursive: true, force: true });
  for (const d of ['game', 'lib']) fs.mkdirSync(path.join(src, d), { recursive: true });
  for (const f of ['main.js', 'update.js']) fs.copyFileSync(at(f), path.join(src, f));
  const { name, productName, version, description, main } = require('./package.json');
  fs.writeFileSync(path.join(src, 'package.json'), JSON.stringify({ name, productName, version, description, main }));
  fs.copyFileSync(process.env.GAME || at('..', 'index.html'), path.join(src, 'game', 'index.html'));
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
  console.log(out);
})().catch(e => { console.error(e); process.exit(1); });
