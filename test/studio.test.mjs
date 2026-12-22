// SPDX-License-Identifier: GPL-3.0-only
// Tests for the zip code (lib/zip.js), the project file format (src/rprj.js),
// the build, and that lib/ matches the shared library folder when it is there.
//     node test/studio.test.mjs        (npm test)

import fs from 'fs';
import path from 'path';
import assert from 'assert/strict';
import { fileURLToPath } from 'url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
globalThis.MinoarcKinds = await import('../lib/kinds.mjs');
await import('../lib/zip.js');
await import('../src/rprj.js');
const Z = globalThis.MinoarcZip, P = globalThis.MinoarcProjectFile;
const { build } = await import('../scripts/build.mjs');
const { FILES, LIBRARY } = await import('../scripts/sync-library.mjs');
const { compareLibrary } = await import('../lib/build-tools.mjs');

let passed = 0, failed = 0;
async function test(name, f) {
  try { await f(); passed++; }
  catch (e) { failed++; console.error(`FAIL ${name}\n  ${e.stack || e}`); }
}
const enc = (s) => new TextEncoder().encode(s);
const rejects = (p, re) => assert.rejects(p, (e) => re.test(e.message) || assert.fail(`wrong error: ${e.message}`));

// ---------------------------------------------------------------- zip
await test('crc32 of the standard check string', () => assert.equal(Z.crc32(enc('123456789')), 0xcbf43926));
await test('crc32 of nothing is 0', () => assert.equal(Z.crc32(new Uint8Array(0)), 0));

await test('zip and unzip give back every entry', async () => {
  const big = enc('minoarc '.repeat(5000));
  const noise = Uint8Array.from({ length: 3000 }, (_, i) => (i * 2654435761) >>> 24);
  const entries = [{ name: 'a.txt', bytes: enc('hello') }, { name: 'songs/théme ♪.rsng', bytes: big },
    { name: 'empty', bytes: new Uint8Array(0) }, { name: 'graphics/noise.rgfx', bytes: noise }];
  const z = await Z.zip(entries);
  assert.ok(Z.isZip(z));
  const back = await Z.unzip(z);
  assert.deepEqual(back.map((e) => e.name), entries.map((e) => e.name));
  for (let i = 0; i < entries.length; i++) assert.deepEqual(back[i].bytes, entries[i].bytes);
  assert.ok(z.length < big.length / 10, 'repeating text is deflated');
});

await test('zip keeps the date to 2 s', async () => {
  const d = new Date(2026, 11, 15, 9, 30, 42).getTime();
  const [e] = await Z.unzip(await Z.zip([{ name: 'x', bytes: enc('x'), date: d }]));
  assert.equal(e.date, d);
});

await test('zip refuses an empty or repeated name', async () => {
  await rejects(Z.zip([{ name: '', bytes: enc('x') }]), /empty or used twice/);
  await rejects(Z.zip([{ name: 'a', bytes: enc('x') }, { name: 'a', bytes: enc('y') }]), /used twice/);
});

await test('unzip refuses what is not a zip', async () => {
  await rejects(Z.unzip(enc('not a zip at all, just text that is long enough')), /not a zip/);
});

await test('unzip finds a changed byte through the check', async () => {
  const z = await Z.zip([{ name: 'a.bin', bytes: Uint8Array.from({ length: 64 }, (_, i) => i * 7) }]);
  const bad = z.slice();
  bad[30 + 'a.bin'.length + 5] ^= 0xff;                          // in the stored or deflated data
  await assert.rejects(Z.unzip(bad));
});

await test('unzip skips folder entries', async () => {
  // A folder entry, as zip tools write them, then a file.
  const z = await Z.zip([{ name: 'songs/', bytes: new Uint8Array(0) }, { name: 'songs/a.rsng', bytes: enc('A') }]);
  const back = await Z.unzip(z);
  assert.deepEqual(back.map((e) => e.name), ['songs/a.rsng']);
});

// ---------------------------------------------------------------- project files
const project = { id: 'k3x9q2fa', name: 'My game', created: 1765000000000, updated: 1765100000000 };
const files = [
  { id: '7mwd4c1z', project: project.id, kind: 'song', name: 'Theme', fileName: 'theme.rsng', bytes: enc('RSNG theme'), dirty: true, view: { row: 4 }, handle: null, created: 1765000001000, updated: 1765000002000 },
  { id: 'p0v8n6ts', project: project.id, kind: 'graphics', name: 'Hero', fileName: 'hero.rgfx', bytes: enc('RGFX hero'), dirty: false, view: { zoom: 8 }, handle: {}, created: 1765000003000, updated: 1765000004000 },
  { id: 'aaaaaaaa', project: project.id, kind: 'song', name: 'Theme 2', fileName: 'theme.rsng', bytes: enc('RSNG other'), view: {}, created: 1765000005000, updated: 1765000006000 },
  { id: 'cccccccc', project: project.id, kind: 'layer', name: 'World', fileName: 'world.rlay', bytes: enc('RLAY'), view: {}, created: 1765000007000, updated: 1765000008000 },
  { id: 'bbbbbbbb', project: project.id, kind: 'level', name: 'Level 1', fileName: 'one.rlvl', bytes: enc('LVL'), view: {}, created: 1765000007000, updated: 1765000008000 },
];

await test('a project goes out and comes back the same', async () => {
  const bytes = await P.exportProject(project, files);
  const back = await P.readProject(bytes);
  assert.deepEqual(back.project, project);
  assert.equal(back.files.length, files.length);
  for (let i = 0; i < files.length; i++) {
    const a = files[i], b = back.files[i];
    for (const k of ['id', 'kind', 'name', 'fileName', 'view', 'created', 'updated']) assert.deepEqual(b[k], a[k], k);
    assert.deepEqual(b.bytes, a.bytes);
    assert.equal('handle' in b, false, 'no disk handle in a project file');
  }
  assert.deepEqual(back.skipped, []);
});

await test('the archive is laid out by kind, with a readable list', async () => {
  const names = (await Z.unzip(await P.exportProject(project, files))).map((e) => e.name);
  assert.deepEqual(names, ['minoarc-project.json', 'songs/theme.rsng', 'graphics/hero.rgfx', 'songs/theme (2).rsng', 'layers/world.rlay', 'level/one.rlvl']);
  const man = JSON.parse(new TextDecoder().decode((await Z.unzip(await P.exportProject(project, files)))[0].bytes));
  assert.equal(man.format, 'minoarc-project');
  assert.equal(man.version, 1);
  assert.equal(man.files[2].path, 'songs/theme (2).rsng');
});

await test('readProject refuses what is not a project', async () => {
  await rejects(P.readProject(enc('hello there, I am not a zip')), /not a Minoarc project/);
  await rejects(P.readProject(await Z.zip([{ name: 'x.txt', bytes: enc('x') }])), /holds no minoarc-project\.json/);
  await rejects(P.readProject(await Z.zip([{ name: 'minoarc-project.json', bytes: enc('{oops') }])), /not readable JSON/);
  await rejects(P.readProject(await Z.zip([{ name: 'minoarc-project.json', bytes: enc('{"format":"other"}') }])), /not a Minoarc project/);
});

const withManifest = (man, extra = []) => Z.zip([{ name: 'minoarc-project.json', bytes: enc(JSON.stringify(man)) }, ...extra]);

await test('readProject refuses a newer version', async () => {
  await rejects(P.readProject(await withManifest({ format: 'minoarc-project', version: 2, project: {}, files: [] })), /version 2/);
});

await test('readProject refuses a listed file that is missing', async () => {
  await rejects(P.readProject(await withManifest({ format: 'minoarc-project', version: 1, project: { name: 'x' },
    files: [{ id: 'abcdefgh', kind: 'song', path: 'songs/gone.rsng' }] })), /does not hold it/);
});

await test('readProject cleans what it reads', async () => {
  const back = await P.readProject(await withManifest({
    format: 'minoarc-project', version: 1, project: { id: '../../x', name: '' },
    files: [
      { id: 'NOT-AN-ID', kind: 'song', path: 'songs/a.rsng', fileName: '../../etc/passwd', name: 7, view: [1, 2] },
      { id: 'abcdefgh', kind: 'graphics', path: 'graphics/b.rgfx', fileName: 'b.rgfx', name: 'B', view: { z: 1 } },
      { id: 'abcdefgh', kind: 'graphics', path: 'graphics/c.rgfx', fileName: 'c.rgfx', name: 'C' },
    ],
  }, [{ name: 'songs/a.rsng', bytes: enc('A') }, { name: 'graphics/b.rgfx', bytes: enc('B') }, { name: 'graphics/c.rgfx', bytes: enc('C') },
    { name: 'notes.txt', bytes: enc('extra') }]));
  assert.equal(back.project.id, null, 'a bad project id is dropped');
  assert.equal(back.project.name, 'Imported project');
  assert.equal(back.files[0].id, null);
  assert.equal(back.files[0].fileName, '_.._etc_passwd');
  assert.equal(back.files[0].name, 'a.rsng');
  assert.deepEqual(back.files[0].view, {});
  assert.equal(back.files[1].id, 'abcdefgh');
  assert.equal(back.files[2].id, null, 'a repeated file id is dropped');
  assert.deepEqual(back.skipped, ['notes.txt']);
});

await test('readProject refuses a bad kind', async () => {
  await rejects(P.readProject(await withManifest({ format: 'minoarc-project', version: 1, project: { name: 'x' },
    files: [{ id: 'abcdefgh', kind: '<script>', path: 'a' }] }, [{ name: 'a', bytes: enc('a') }])), /no valid kind/);
});

await test('kinds and file names', () => {
  assert.equal(P.kindOfFileName('Theme.RSNG'), 'song');
  assert.equal(P.kindOfFileName('hero.rgfx'), 'graphics');
  assert.equal(P.kindOfFileName('world.RLAY'), 'layer');
  assert.equal(MinoarcKinds.appUrl('layer', { project: 'abc', file: 'def' }), 'https://minoarc.com/layers/?project=abc&layer=def');
  assert.equal(P.kindOfFileName('notes.txt'), null);
  assert.equal(P.safeFileName('a/b\\c:d', 'x'), 'a_b_c_d');
  assert.equal(P.safeFileName('...', 'x'), 'x');
  assert.equal(P.projectFileName({ name: 'My: game?' }), 'My_ game_.rprj');
  assert.equal(P.KINDS.song.app, 'voices');
  assert.equal(P.KINDS.graphics.app, 'pixels');
});

// ---------------------------------------------------------------- build and library
await test('the build fills every placeholder and ends no script early', () => {
  const html = build();
  for (const m of ['/*MINOARC_STORE*/', '/*MINOARC_ZIP*/', '/*MINOARC_BASE64*/', '/*MINOARC_KINDS*/', '/*MINOARC_TEXT*/', '/*MINOARC_TOOLS*/', '/*MINOARC_WEBMCP*/', '/*MINOARC_FILES*/', '/*MINOARC_PAGE*/', '/*MINOARC_THEME*/', '/*RPRJ_JS*/', '/*APP_JS*/', '<!--FAVICON-->', '<!--LOGO-->', '<!--MINOARC_FAVICON-->', '<!--MINOARC_LOGO-->']) assert.ok(!html.includes(m), m);
  for (const g of ['globalThis.MinoarcStore', 'globalThis.MinoarcZip', 'globalThis.MinoarcBase64', 'globalThis.MinoarcKinds', 'globalThis.MinoarcText', 'globalThis.MinoarcTools', 'globalThis.MinoarcWebMcp', 'globalThis.MinoarcFiles', 'globalThis.MinoarcPage', 'globalThis.MinoarcProjectFile', 'document.minoarc.studio']) assert.ok(html.includes(g), g);
  assert.equal((html.match(/<\/script>/g) || []).length, 11);
  const theme = html.indexOf('The Minoarc look that every page shares');
  assert.ok(theme > 0 && html.indexOf('<style>', theme) > theme, 'the shared theme comes before the page\'s own style');
});

await test('a shared ES module becomes a classic script with one global', async () => {
  const { moduleScript } = await import('../scripts/build.mjs');
  const scope = {};
  new Function('globalThis', moduleScript('lib/base64.mjs', 'MinoarcBase64'))(scope);
  const B = scope.MinoarcBase64;
  assert.deepEqual(Object.keys(B).sort(), ['base64ToBytes', 'bytesToBase64']);
  assert.equal(B.bytesToBase64(new TextEncoder().encode('Minoarc')), Buffer.from('Minoarc').toString('base64'));
  assert.deepEqual(Array.from(B.base64ToBytes('data:application/octet-stream;base64,QUJD')), [65, 66, 67]);
});

await test('lib/ matches the shared library folder', () => {
  if (!fs.existsSync(LIBRARY)) { console.log(`  (skipped: ${LIBRARY} is not here)`); return; }
  for (const r of compareLibrary(ROOT, LIBRARY, FILES))
    assert.ok(r.same, r.stray ? `${r.lib} is not one of the library files in scripts/sync-library.mjs` : `${r.lib} differs from ${path.join(LIBRARY, r.file)}: run npm run sync-library`);
});

console.log(`${passed} passed, ${failed} failed`);
if (failed) process.exit(1);
