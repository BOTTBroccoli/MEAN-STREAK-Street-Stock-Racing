// Picks which copy of the game to play and fetches a newer one from GitHub when there is one.
const fs = require('fs'), path = require('path');

const URL_ = 'https://raw.githubusercontent.com/BOTTBroccoli/MEAN-STREAK-Street-Stock-Racing/main/index.html';
const TIMEOUT = 8000;

// The version shown in the game's top right corner, or null when the text is not a complete copy of the game.
function versionOf(html) {
  const m = /id="ver">v(\d+)\.(\d+)\.(\d+)/.exec(html);
  return m && /<\/html>\s*$/i.test(html) ? m.slice(1).map(Number) : null;
}
function newerOrSame(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
}
function read(file) {
  try {
    const html = fs.readFileSync(file, 'utf8'), v = versionOf(html);
    return v && { html, v };
  } catch { return null; }
}

// The newest of the copy that came with the app and the last one downloaded.
function installed(bundled, saved) {
  const a = read(bundled), b = read(saved);
  return b && (!a || newerOrSame(b.v, a.v)) ? b : a;
}

// Never throws: with no internet, or a broken file on GitHub, the installed copy is played.
async function latest(fetch, bundled, saved) {
  const have = installed(bundled, saved);
  try {
    const r = await fetch(URL_, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) return have;
    const html = await r.text(), v = versionOf(html);
    if (!v || (have && (html === have.html || !newerOrSame(v, have.v)))) return have;
    try {
      fs.mkdirSync(path.dirname(saved), { recursive: true });
      fs.writeFileSync(saved + '.part', html);
      fs.renameSync(saved + '.part', saved);
    } catch (e) { console.error('Could not save the update:', e.message); }
    return { html, v };
  } catch { return have; }
}

module.exports = { versionOf, newerOrSame, installed, latest };
