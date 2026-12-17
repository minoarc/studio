#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-only
// Build the studio as one self-contained page:
//
//     node scripts/build.mjs [out dir]        (npm run build)
//
// dist/index.html is page/index.html with the shared store, zip and disk code
// (lib/), the project file format (src/rprj.js) and the page (page/app.js)
// inlined, each a classic script. A shared ES module (lib/*.mjs) is inlined
// as a classic script too, by moduleScript(), which sets one global.

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

// An ES module of the shared library (lib/*.mjs, no imports) as a classic
// script that sets globalThis[name] to an object of its exports.
export function moduleScript(file, name) {
  const names = [];
  const body = read(file).split('\n').map((line) => {
    if (/^\s*import\b/.test(line)) throw new Error(`${file}: imports are not joined here: "${line.trim()}"`);
    const m = /^export (function|const|let|class) (\w+)/.exec(line);
    if (m) { names.push(m[2]); return line.slice('export '.length); }
    if (/^\s*export\b/.test(line)) throw new Error(`${file}: "${line.trim()}" is not a form scripts/build.mjs can join`);
    return line;
  }).join('\n');
  return `globalThis.${name} = (() => {\n'use strict';\n${body}\nreturn { ${names.join(', ')} };\n})();\n`;
}

// The page with its placeholders filled; </ is written <\/ so nothing ends a script early.
export function build() {
  let html = read('page/index.html');
  for (const [marker, text] of [['/*MINOARC_STORE*/', () => read('lib/minoarc-store.js')], ['/*MINOARC_ZIP*/', () => read('lib/zip.js')],
    ['/*MINOARC_BASE64*/', () => moduleScript('lib/base64.mjs', 'MinoarcBase64')], ['/*MINOARC_KINDS*/', () => moduleScript('lib/kinds.mjs', 'MinoarcKinds')], ['/*MINOARC_TEXT*/', () => moduleScript('lib/text.mjs', 'MinoarcText')], ['/*MINOARC_TOOLS*/', () => moduleScript('lib/tools.mjs', 'MinoarcTools')], ['/*MINOARC_WEBMCP*/', () => moduleScript('lib/webmcp.mjs', 'MinoarcWebMcp')], ['/*MINOARC_FILES*/', () => read('lib/minoarc-files.js')], ['/*MINOARC_THEME*/', () => read('lib/minoarc-theme.css')],
    ['/*RPRJ_JS*/', () => read('src/rprj.js')], ['/*APP_JS*/', () => read('page/app.js')]]) {
    if (html.split(marker).length !== 2) throw new Error(`page/index.html must hold ${marker} once`);
    html = html.replace(marker, () => text().replace(/<\//g, '<\\/'));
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
