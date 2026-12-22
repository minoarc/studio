# Minoarc studio

The project manager for the Minoarc pages. It runs in the browser and keeps
your work in the browser (IndexedDB); there is no server and nothing is
uploaded.

**Live:** https://minoarc.com/studio/

- Make, rename and delete **projects**: named folders that hold songs from the
  [Voices](https://minoarc.com/voices/) graphics from
  [Pixels](https://minoarc.com/pixels/) and reusable tile layers from
  [Layers](https://minoarc.com/layers/).
- See each project's files and **open** them in the page that edits them
  (`/voices/?project=…&song=…`, `/pixels/?project=…&graphics=…`, `/layers/?project=…&layer=…`).
- **Export** a whole project as one `.rprj` file (a zip archive) and
  **import** it again, here or in another browser ([docs/rprj.md](docs/rprj.md)).
- Add `.rsng`, `.rgfx` and `.rlay` files from disk, download single files.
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
| `lib/` | copies of the shared library files: the store (`minoarc-store.js`), zip (`zip.js`) base64 (`base64.mjs`, an ES module the build inlines as the global `MinoarcBase64`), the file kinds and app addresses (`kinds.mjs`, inlined as `MinoarcKinds`; `src/rprj.js` takes its kinds from it), the text helpers (`text.mjs`, inlined as `MinoarcText`), the tool table core (`tools.mjs`, as `MinoarcTools`) and WebMCP (`webmcp.mjs`, as `MinoarcWebMcp`), the shared look (`minoarc-theme.css`, inlined before the page's own CSS) saving and dropped files (`minoarc-files.js`), and the build steps and local web server the scripts run (`build-tools.mjs`, `serve.mjs`, from the library's `node/` part); edited in the library folder, copied with `npm run sync-library` |
| `scripts/build.mjs` | builds `dist/index.html`, the page with every script inlined |
| `scripts/serve.mjs` | serves `dist/` on `127.0.0.1` |
| `test/` | the tests |
| `.github/workflows/pages.yml` | tests every push and pull request; on `main`, builds the page and publishes it to GitHub Pages |

```sh
npm test               # the tests
npm run build          # dist/index.html
npm run serve          # http://127.0.0.1:8000/
npm run sync-library   # copy ../library/src core, browser and node files into lib/
```

## Licence

GPL-3.0-only, see [LICENSE](LICENSE).
