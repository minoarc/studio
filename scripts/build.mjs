#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// Build the studio as one self-contained page:
//
//     node scripts/build.mjs [out dir]        (npm run build)
//
// dist/index.html is page/index.html with the shared store and zip code
// (lib/), the project file format (src/rprj.js) and the page (page/app.js)
// inlined, each a classic script.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// The page with its placeholders filled; </ is written <\/ so nothing ends a script early.
export function build() {
  let html = read('page/index.html');
  for (const [marker, file] of [['/*MINOARC_STORE*/', 'lib/minoarc-store.js'], ['/*MINOARC_ZIP*/', 'lib/zip.js'],
    ['/*RPRJ_JS*/', 'src/rprj.js'], ['/*APP_JS*/', 'page/app.js']]) {
    if (html.split(marker).length !== 2) throw new Error(`page/index.html must hold ${marker} once`);
    html = html.replace(marker, () => read(file).replace(/<\//g, '<\\/'));
  }
  return html;
}

const direct = (() => { try { return fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { return false; } })();
if (direct) {
  try {
    const out = process.argv[2] || path.join(ROOT, 'dist'), html = build();
    fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'index.html'), html);
    console.log(`${path.join(out, 'index.html')}: ${Buffer.byteLength(html)} bytes`);
  } catch (e) { console.error('scripts/build.mjs: ' + e.message); process.exit(1); }
}
