// SPDX-License-Identifier: GPL-3.0-only
// Minoarc project files (.rprj): a whole browser project, its songs, graphics
// and any later kinds, in one zip archive, for moving a project to another
// browser or machine or keeping a copy on disk (docs/projects.md, "Project
// files"). Needs MinoarcZip (lib/zip.js).
// A classic script: it sets globalThis.MinoarcProjectFile. It runs in browsers
// and in Node 24 (import lib/zip.js and then this file for their side effects).

(function () {
  'use strict';
  const FORMAT = 'minoarc-project', VERSION = 1, MANIFEST = 'minoarc-project.json', EXT = '.rprj';
  const ID = /^[0-9a-z]{8}$/, KIND = /^[a-z][a-z0-9-]{0,31}$/;

  // The kinds this page knows: where they live in an archive, their file
  // extension, and the Minoarc page that edits them (its folder on
  // minoarc.com and the address parameter that names the file).
  const KINDS = {
    song: { label: 'Song', plural: 'Songs', folder: 'songs', ext: '.rsng', app: 'tracker', appName: 'Tracker', param: 'song' },
    graphics: { label: 'Graphics', plural: 'Graphics', folder: 'graphics', ext: '.rgfx', app: 'sprites', appName: 'Sprites', param: 'graphics' },
  };

  // The kind of a file on disk, from its extension, or null.
  function kindOfFileName(name) {
    const n = String(name).toLowerCase();
    for (const [kind, k] of Object.entries(KINDS)) if (n.endsWith(k.ext)) return kind;
    return null;
  }

  // A plain file name: no folders, no control characters, not empty.
  function safeFileName(name, fallback) {
    const n = String(name || '').replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, '_').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120);
    return n || fallback;
  }

  const text = (v, max, fallback) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : fallback);
  const time = (v, fallback) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback);
  // A record's view (the owning page's own state) as plain JSON, or {}.
  function plainView(v) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    try { const s = JSON.stringify(v); return s.length <= 1 << 20 ? JSON.parse(s) : {}; } catch { return {}; }
  }

  // A project and its file records (with bytes) → the .rprj bytes.
  async function exportProject(project, files) {
    const used = new Set([MANIFEST]), entries = [], list = [];
    for (const f of files) {
      const k = KINDS[f.kind], folder = k ? k.folder : (KIND.test(f.kind) ? f.kind : 'other');
      const base = safeFileName(f.fileName || f.name, 'file' + (k ? k.ext : ''));
      let path = `${folder}/${base}`;
      for (let n = 2; used.has(path); n++) {
        const dot = base.lastIndexOf('.');
        path = dot > 0 ? `${folder}/${base.slice(0, dot)} (${n})${base.slice(dot)}` : `${folder}/${base} (${n})`;
      }
      used.add(path);
      entries.push({ name: path, bytes: f.bytes, date: f.updated });
      list.push({ id: f.id, kind: f.kind, name: f.name, fileName: f.fileName, path, view: plainView(f.view), created: f.created, updated: f.updated });
    }
    const manifest = {
      format: FORMAT, version: VERSION, exported: Date.now(), by: 'Minoarc studio',
      project: { id: project.id, name: project.name, created: project.created, updated: project.updated },
      files: list,
    };
    entries.unshift({ name: MANIFEST, bytes: new TextEncoder().encode(JSON.stringify(manifest, null, 2) + '\n') });
    return globalThis.MinoarcZip.zip(entries);
  }

  // The .rprj bytes → { project, files, skipped }: the project and its file
  // records with bytes, checked and cleaned; ids that are not store ids come
  // back as null (the caller makes new ones). skipped lists archive entries
  // that are not part of the project. Throws with a plain message on a file
  // that is not a Minoarc project.
  async function readProject(bytes) {
    const Z = globalThis.MinoarcZip;
    if (!Z.isZip(bytes)) throw new Error('This is not a Minoarc project file (.rprj).');
    const entries = await Z.unzip(bytes), byName = new Map(entries.map((e) => [e.name, e]));
    const m = byName.get(MANIFEST);
    if (!m) throw new Error(`This zip holds no ${MANIFEST}, so it is not a Minoarc project file.`);
    let man;
    try { man = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(m.bytes)); }
    catch { throw new Error(`${MANIFEST} is not readable JSON.`); }
    if (!man || man.format !== FORMAT || !man.project || !Array.isArray(man.files)) throw new Error('This is not a Minoarc project file.');
    if (!Number.isInteger(man.version) || man.version > VERSION)
      throw new Error(`This project file is version ${man.version}; this page reads version ${VERSION} and older. Reload the page for a newer studio.`);
    const now = Date.now(), p = man.project;
    const project = {
      id: ID.test(p.id) ? p.id : null,
      name: text(p.name, 200, 'Imported project'),
      created: time(p.created, now), updated: time(p.updated, now),
    };
    const files = [], ids = new Set(), used = new Set([MANIFEST]);
    for (const f of man.files) {
      if (!f || typeof f.path !== 'string' || !byName.has(f.path) || used.has(f.path)) throw new Error(`The project file lists ${f && f.path} but does not hold it.`);
      if (typeof f.kind !== 'string' || !KIND.test(f.kind)) throw new Error(`${f.path} has no valid kind.`);
      used.add(f.path);
      const id = ID.test(f.id) && !ids.has(f.id) ? f.id : null;
      if (id) ids.add(id);
      const fallback = f.path.slice(f.path.lastIndexOf('/') + 1);
      files.push({
        id, kind: f.kind,
        name: text(f.name, 200, fallback),
        fileName: safeFileName(f.fileName, safeFileName(fallback, 'file')),
        bytes: byName.get(f.path).bytes,
        view: plainView(f.view),
        created: time(f.created, now), updated: time(f.updated, now),
      });
    }
    const skipped = entries.map((e) => e.name).filter((n) => !used.has(n));
    return { project, files, skipped };
  }

  // A file name for a project's archive.
  const projectFileName = (project) => safeFileName(project.name, 'project') + EXT;

  globalThis.MinoarcProjectFile = { FORMAT, VERSION, MANIFEST, EXT, KINDS, kindOfFileName, safeFileName, exportProject, readProject, projectFileName };
})();
