# Windows app

Each time it opens, the app reads `index.html` from the `main` branch, keeps it if its version is the same or newer, and plays it.
With no internet, or if the file is broken, it plays the last good copy. A new game version needs no new app: just update `index.html`.

Build: `npm ci`, then `npm run build`. Zip the folder in `dist`.
