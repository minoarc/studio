# Minoarc studio

The project manager for the Minoarc pages. It runs in the browser and keeps
your work in the browser (IndexedDB); there is no server and nothing is
uploaded.

**Live:** https://minoarc.com/studio/

- Make, rename and delete **projects**: named folders that hold songs from the
  [tracker](https://minoarc.com/tracker/) and graphics from
  [sprites](https://minoarc.com/sprites/).
- See each project's files and **open** them in the page that edits them
  (`/tracker/?project=…&song=…`, `/sprites/?project=…&graphics=…`).
- **Export** a whole project as one `.rprj` file (a zip archive) and
  **import** it again, here or in another browser ([docs/rprj.md](docs/rprj.md)).
- Add `.rsng` and `.rgfx` files from disk, download single files.
- Scripts in the browser's console: `document.minoarc.studio`
  (`listProjects`, `getProject`, `openProject`, `newProject`, `renameProject`,
  `deleteProject`, `deleteFile`, `exportProject`, `importProject`).

Every Minoarc page on minoarc.com shares one store, as the contract
`docs/projects.md` in the shared library describes.

## The code

A Node package with no dependencies (Node 24.22.1 or later):

| Path | What it is |
| --- | --- |
| `page/` | the page (`index.html`) and its code (`app.js`) |
| `src/rprj.js` | the project file format (`.rprj`) |
| `lib/` | copies of the shared library files: the store (`minoarc-store.js`) and zip (`zip.js`); edited in the library folder, copied with `npm run sync-library` |
| `scripts/build.mjs` | builds `dist/index.html`, the page with every script inlined |
| `scripts/serve.mjs` | serves `dist/` on `127.0.0.1` |
| `test/` | the tests |
| `.github/workflows/pages.yml` | tests every push and pull request; on `main`, builds the page and publishes it to GitHub Pages |

```sh
npm test               # the tests
npm run build          # dist/index.html
npm run serve          # http://127.0.0.1:8000/
npm run sync-library   # copy ../library/src files into lib/
```

## Licence

GPL-3.0-only, see [LICENSE](LICENSE).
