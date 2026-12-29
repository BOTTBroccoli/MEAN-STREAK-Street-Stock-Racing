# Steam version

Plays only the game file it was built with (`game/index.html`). It never updates itself from GitHub, because Steam delivers updates.
Room codes work as in the browser version, and players on Steam and in a browser can share a room.

New release: copy the new `index.html` into `game/`, run `npm ci` and `npm run build`, then upload what is inside `dist/MEAN STREAK-win32-x64` to Steam.
Launch option on Steam: `MEAN STREAK.exe`. No app ID or Steam SDK is built in, so there are no achievements or Steam invites.

Test: `node test.js`, or push a change here and GitHub tests it on Windows.
