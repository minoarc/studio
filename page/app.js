// SPDX-License-Identifier: GPL-3.0-only
// Minoarc studio: the project manager. It reads and writes the shared store
// (MinoarcStore, lib/minoarc-store.js) as docs/projects.md says, exports and
// imports projects as .rprj files (MinoarcProjectFile, src/rprj.js), and
// opens files in the page that edits them.
// The address holds what is shown: ?project=<id>&q=<search>&kinds=<kinds>.

(function () {
  'use strict';
  const M = globalThis.MinoarcStore, P = globalThis.MinoarcProjectFile, KINDS = P.KINDS;
  const $ = (id) => document.getElementById(id);
  const T = globalThis.MinoarcText, esc = T.escapeHtml;   // lib/text.mjs

  // The other Minoarc pages: beside this one on minoarc.com, else the live site
  // (a page served from elsewhere has its own browser storage, so its projects
  // are not the live site's).
  const ON_SITE = location.hostname === 'minoarc.com';
  const SITE = ON_SITE ? location.origin + '/' : MinoarcKinds.MINOARC_SITE;
  const appUrl = (kind, project, file) => MinoarcKinds.appUrl(kind, { project, file, site: SITE });   // lib/kinds.mjs

  // ---------------------------------------------------------------- state
  let projects = [], counts = new Map(), current = null, files = [];
  const q = new URLSearchParams(location.search);
  const view = {
    project: q.get('project') || '',
    search: q.get('q') || '',
    kinds: q.has('kinds') ? new Set(q.get('kinds').split(',').filter(Boolean)) : null,   // null: all ticked
  };
  function keepAddress() {
    const u = new URLSearchParams();
    if (view.project) u.set('project', view.project);
    if (view.search) u.set('q', view.search);
    if (view.kinds) u.set('kinds', [...view.kinds].join(','));
    const s = u.toString(), url = location.pathname + (s ? '?' + s : '') + location.hash;
    if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
  }

  function status(text, error) {
    $('status').textContent = text;
    $('status').title = text;
    document.querySelector('footer').classList.toggle('error', !!error);
  }
  const fail = (e) => status(e && e.message ? e.message : String(e), true);

  const plural = T.plural, size = T.formatSize, ago = (ms) => T.formatAgo(ms);
  const when = (ms) => new Date(ms).toLocaleString();
  function kindsText(c) {
    const parts = Object.keys(KINDS).filter((k) => c[k]).map((k) => plural(c[k], KINDS[k].label.toLowerCase(), KINDS[k].plural.toLowerCase()));
    const other = Object.keys(c).filter((k) => !KINDS[k]).reduce((n, k) => n + c[k], 0);
    if (other) parts.push(plural(other, 'other file'));
    return parts.join(' · ') || 'empty';
  }

  // ---------------------------------------------------------------- drawing
  async function load() {
    projects = await M.listProjects();
    counts = new Map(await Promise.all(projects.map(async (p) => [p.id, await M.countFiles(p.id)])));
    current = projects.find((p) => p.id === view.project) || null;
    files = current ? (await M.listFiles(current.id)).sort((a, b) => a.created - b.created) : [];
    drawList();
    drawProject();
    usage();
  }
  let loading = null, again = false;
  function reload() {
    if (loading) { again = true; return loading; }
    loading = load().catch(fail).finally(() => { loading = null; if (again) { again = false; reload(); } });
    return loading;
  }

  function drawList() {
    const s = view.search.trim().toLowerCase();
    const shown = projects.filter((p) => !s || p.name.toLowerCase().includes(s));
    $('pcount').textContent = projects.length ? String(projects.length) : '';
    $('plist').innerHTML = shown.length ? shown.map((p) => `
      <li data-id="${p.id}" class="${p.id === view.project ? 'sel' : ''}" tabindex="0" title="${esc(p.name)}: changed ${esc(when(p.updated))}">
        <div class="pn">${esc(p.name)}</div>
        <div class="pm">${esc(kindsText(counts.get(p.id) || {}))} · ${esc(ago(p.updated))}</div>
      </li>`).join('')
      : `<li class="none">${projects.length ? 'No project matches.' : 'No projects in this browser yet.'}</li>`;
  }

  function fileRow(f) {
    const k = KINDS[f.kind], kindClass = k ? f.kind : 'other';
    const open = k ? `<a class="btn small edit" href="${esc(appUrl(f.kind, f.project, f.id))}" target="minoarc-${k.app}" title="Open ${esc(f.name)} in ${k.appName.toLowerCase()}">Open in ${k.appName.toLowerCase()} ↗</a>` : '';
    return `<tr data-id="${f.id}">
      <td><span class="kind ${kindClass}">${esc(k ? k.label.toLowerCase() : f.kind)}</span></td>
      <td class="name">${esc(f.name)}${f.dirty ? '<span class="dirty" title="Changed since it was last saved to disk">•</span>' : ''}</td>
      <td class="mono">${esc(f.fileName || '')}</td>
      <td class="mono">${size(f.bytes ? f.bytes.length : 0)}</td>
      <td class="mono" title="${esc(when(f.updated))}">${esc(ago(f.updated))}</td>
      <td class="acts">${open}<button class="small" data-act="download" title="Save this file to disk">Download</button><button class="small del" data-act="delete" title="Delete this file from the project">Delete</button></td>
    </tr>`;
  }

  function kindsFilter() {
    const all = Object.keys(KINDS), on = view.kinds || new Set(all);
    const label = !view.kinds || all.every((k) => on.has(k)) ? 'All kinds' : all.filter((k) => on.has(k)).map((k) => KINDS[k].plural).join(', ') || 'No kinds';
    return `<details class="dd" id="kinds"><summary title="Show only some kinds of file">${esc(label)}</summary><div class="menu">
      ${all.map((k) => `<label><input type="checkbox" value="${k}" ${on.has(k) ? 'checked' : ''}> ${esc(KINDS[k].plural)}</label>`).join('')}
    </div></details>`;
  }

  function drawProject() {
    const c = $('center');
    const kindsOpen = $('kinds') && $('kinds').open;
    if (!current) {
      c.innerHTML = `<div class="empty">
        <h3>${projects.length ? 'Pick a project' : 'No projects yet'}</h3>
        <p>${projects.length ? 'Choose a project on the left to see its songs, graphics and layers, or start a new one.'
          : 'A project keeps the songs you make in Voices, the graphics you make in Pixels and the layers you make in Layers together, in this browser.'}</p>
        ${view.project ? `<p class="meta">There is no project ${esc(view.project)} in this browser.</p>` : ''}
        <div class="row"><button class="add primary" data-act="new">New project</button><button class="add" data-act="import">Import…</button></div>
      </div>`;
      return;
    }
    const c0 = counts.get(current.id) || {};
    const on = view.kinds || new Set(Object.keys(KINDS));
    const shown = files.filter((f) => !KINDS[f.kind] || on.has(f.kind));
    const total = files.reduce((n, f) => n + (f.bytes ? f.bytes.length : 0), 0);
    c.innerHTML = `
      <div class="ptitle">
        <h3>${esc(current.name)}</h3>
        <button class="small edit" data-act="rename" title="Change the project's name">Rename</button>
      </div>
      <p class="meta">${esc(kindsText(c0))} · ${size(total)} · made <b>${esc(when(current.created))}</b> · changed <b>${esc(when(current.updated))}</b> · id ${esc(current.id)}</p>
      <div class="row">
        <span class="label">Open in</span>
        ${Object.entries(KINDS).map(([kind, k]) => `<a class="btn edit" href="${esc(appUrl(kind, current.id))}" target="minoarc-${k.app}" title="Open this project in ${k.appName.toLowerCase()}: its newest ${k.label.toLowerCase()} file, or a new one">${k.appName} ↗</a>`).join('')}
        <span class="sep"></span>
        <button data-act="export" title="Save the whole project to disk as one .rprj file">Export…</button>
        <button class="q" data-help="export" aria-label="About export">?</button>
        <button class="del" data-act="delete-project" title="Delete this project and all its files from this browser">Delete project</button>
      </div>
      <div class="card">
        <h2 style="margin-top:0">Files ${kindsFilter()}
          <span style="flex:1"></span>
          <button class="small add" data-act="add" title="Copy songs (.rsng), graphics (.rgfx) and layers (.rlay) from disk into this project">Add files…</button>
          <button class="q" data-help="add" aria-label="About adding files">?</button>
        </h2>
        <table class="files">
          <thead><tr><th>Kind</th><th>Name</th><th>File</th><th>Size</th><th>Changed</th><th></th></tr></thead>
          <tbody>${shown.length ? shown.map(fileRow).join('')
            : `<tr class="none"><td colspan="6">${files.length ? 'No files of the ticked kinds.' : 'No files yet: open the project in Voices or Pixels, or add files from disk.'}</td></tr>`}</tbody>
        </table>
      </div>`;
    if (kindsOpen) $('kinds').open = true;
  }

  async function usage() {
    if (!navigator.storage || !navigator.storage.estimate) return;
    try {
      const e = await navigator.storage.estimate();
      $('usage').textContent = `${size(e.usage || 0)} of ${size(e.quota || 0)}`;
    } catch { /* not told */ }
  }

  function select(id) {
    view.project = id || '';
    keepAddress();
    current = projects.find((p) => p.id === view.project) || null;
    drawList();
    if (!current) { files = []; drawProject(); return; }
    M.listFiles(current.id).then((list) => { if (current && current.id === id) { files = list.sort((a, b) => a.created - b.created); drawProject(); } }).catch(fail);
  }

  // ---------------------------------------------------------------- disk (lib/minoarc-files.js)
  const download = (bytes, name) => MinoarcFiles.download(bytes, name);
  // Saves through the browser's save dialog where it has one (else a download); false when the person cancels.
  async function saveToDisk(bytes, name) {
    return !!(await MinoarcFiles.save(bytes, { name, description: 'Minoarc project', accept: { 'application/zip': [P.EXT] } }));
  }

  // ---------------------------------------------------------------- actions (also the API)
  async function exportBytes(id) {
    const p = await M.getProject(id);
    if (!p) throw new Error(`There is no project ${id} in this browser.`);
    return { project: p, bytes: await P.exportProject(p, await M.listFiles(id)) };
  }
  async function exportToDisk(id) {
    const { project, bytes } = await exportBytes(id);
    const name = P.projectFileName(project);
    if (!(await saveToDisk(bytes, name))) { status('Export cancelled.'); return false; }
    status(`Exported ${project.name} as ${name} (${size(bytes.length)}).`);
    return true;
  }

  // Writes an imported project: under its own id when free (or when replace
  // is set), else as a copy with new ids. Returns the project.
  async function writeImport(read, mode) {
    const taken = read.project.id && (await M.getProject(read.project.id));
    const copy = !read.project.id || (taken && mode !== 'replace');
    if (taken && mode === 'replace') await M.deleteProject(read.project.id);
    const p = Object.assign({}, read.project, { id: copy ? M.newId() : read.project.id });
    if (copy && taken) { p.name = `${read.project.name} (copy)`; p.created = p.updated = Date.now(); }
    const db = await M.open();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(['projects', 'files'], 'readwrite');
      tx.objectStore('projects').put(p);
      const fs = tx.objectStore('files');
      for (const f of read.files) {
        fs.put({ id: copy || !f.id ? M.newId() : f.id, project: p.id, kind: f.kind, name: f.name, fileName: f.fileName, bytes: f.bytes,
          dirty: false, view: f.view, handle: null, created: f.created, updated: f.updated });
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('The import was stopped.'));
    });
    M.tell({ type: 'project-changed', project: p.id });
    return p;
  }

  // Files from disk (.rsng, .rgfx, .rlay) into a project, each as a new file.
  async function addFiles(projectId, list) {
    let n = 0;
    const skipped = [];
    for (const file of list) {
      const kind = P.kindOfFileName(file.name);
      if (!kind) { skipped.push(file.name); continue; }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const name = file.name.replace(/\.[^.]+$/, '') || file.name;
      await M.putFile({ project: projectId, kind, name, fileName: P.safeFileName(file.name, 'file' + KINDS[kind].ext), bytes, dirty: false, view: {}, handle: null });
      n++;
    }
    return { added: n, skipped };
  }

  async function newProject(name) {
    M.persist();
    const p = await M.newProject(String(name || '').trim() || 'My project');
    view.project = p.id;
    keepAddress();
    await reload();
    return p;
  }

  // ---------------------------------------------------------------- dialogs
  function askName({ title, sub, value, ok, okClass }) {
    return new Promise((resolve) => {
      const d = $('d-name');
      $('dn-title').textContent = title; $('dn-sub').textContent = sub;
      $('dn-input').value = value || '';
      $('dn-ok').textContent = ok; $('dn-ok').className = okClass + ' primary';
      let answer = null;
      $('f-name').onsubmit = (e) => { e.preventDefault(); answer = $('dn-input').value.trim(); if (answer) d.close(); };
      $('dn-cancel').onclick = () => d.close();
      d.onclose = () => resolve(answer);
      d.showModal();
      $('dn-input').select();
    });
  }

  async function askNewProject() {
    const name = await askName({ title: 'New project', sub: 'A project keeps songs, graphics and layers together in this browser. Give it a name.', ok: 'Create project', okClass: 'add' });
    if (!name) return;
    const p = await newProject(name);
    status(`Made the project ${p.name}.`);
  }

  async function askRename() {
    if (!current) return;
    const id = current.id;
    const name = await askName({ title: 'Rename project', sub: 'The new name shows in every Minoarc page.', value: current.name, ok: 'Rename', okClass: 'edit' });
    if (!name || name === current.name) return;
    await M.renameProject(id, name);
    await reload();
    status(`Renamed the project to ${name}.`);
  }

  function confirmDelete({ title, sub, items, note, exportable, exportLabel }) {
    return new Promise((resolve) => {
      const d = $('d-del');
      $('dd-title').textContent = title; $('dd-sub').textContent = sub; $('dd-note').textContent = note || '';
      $('dd-list').innerHTML = items.map((t) => `<li>${esc(t)}</li>`).join('');
      $('dd-list').hidden = !items.length;
      $('dd-export').hidden = !exportable;
      $('dd-export').textContent = exportLabel || 'Export first…';
      let answer = false;
      $('dd-cancel').onclick = () => d.close();
      $('dd-ok').onclick = () => { answer = true; d.close(); };
      $('dd-export').onclick = async () => {
        try { if (await exportable()) $('dd-note').textContent = 'Saved to disk. You can delete it now.'; } catch (e) { $('dd-note').textContent = e.message; }
      };
      d.onclose = () => resolve(answer);
      d.showModal();
      $('dd-cancel').focus();
    });
  }

  async function askDeleteProject() {
    if (!current) return;
    const p = current, c = await M.countFiles(p.id), n = Object.values(c).reduce((a, b) => a + b, 0);
    const dirty = files.filter((f) => f.dirty).length;
    const ok = await confirmDelete({
      title: `Delete ${p.name}?`,
      sub: n ? `This deletes the project and its ${plural(n, 'file')} from this browser:` : 'This deletes the empty project from this browser.',
      items: n ? [kindsText(c)] : [],
      note: (dirty ? `${plural(dirty, 'file')} changed since last saved to disk. ` : '') + 'Export the project first to keep a copy on disk.',
      exportable: n ? () => exportToDisk(p.id) : null,
    });
    if (!ok) return;
    await M.deleteProject(p.id);
    view.project = '';
    keepAddress();
    await reload();
    status(`Deleted the project ${p.name}.`);
  }

  async function askDeleteFile(id) {
    const f = files.find((x) => x.id === id);
    if (!f) return;
    const ok = await confirmDelete({
      title: `Delete ${f.name}?`,
      sub: `This deletes the ${(KINDS[f.kind] ? KINDS[f.kind].label : f.kind).toLowerCase()} file ${f.fileName || f.name} from ${current.name}.`,
      items: [],
      note: f.dirty ? 'It changed since it was last saved to disk. Download it first to keep a copy.' : 'Download it first to keep a copy on disk.',
      exportable: () => { download(f.bytes, f.fileName || f.name); return true; },
      exportLabel: 'Download first',
    });
    if (!ok) return;
    await M.deleteFile(id);
    await reload();
    status(`Deleted ${f.name}.`);
  }

  async function askImport(file) {
    M.persist();
    let read;
    try { read = await P.readProject(new Uint8Array(await file.arrayBuffer())); }
    catch (e) { status(`Cannot import ${file.name}: ${e.message}`, true); return; }
    const taken = read.project.id && (await M.getProject(read.project.id));
    const c = {};
    for (const f of read.files) c[f.kind] = (c[f.kind] || 0) + 1;
    const mode = await new Promise((resolve) => {
      const d = $('d-import');
      $('di-sub').textContent = `${file.name} holds the project ${read.project.name}: ${kindsText(c)}.`;
      $('di-list').innerHTML = read.files.map((f) => `<li>${esc(f.name)} <span class="meta">${esc(f.fileName)}</span></li>`).join('')
        + read.skipped.map((n) => `<li class="warn">${esc(n)}: not part of the project, left out</li>`).join('');
      $('di-list').hidden = !read.files.length && !read.skipped.length;
      $('di-clash').hidden = !taken;
      if (taken) $('di-clash').textContent = `This browser already has this project, as ${taken.name} (changed ${when(taken.updated)}). Import it as a copy, or replace the one here and lose its changes.`;
      $('di-replace').hidden = !taken;
      $('di-ok').textContent = taken ? 'Import as a copy' : 'Import';
      let answer = null;
      $('di-cancel').onclick = () => d.close();
      $('di-ok').onclick = () => { answer = 'copy'; d.close(); };
      $('di-replace').onclick = () => { answer = 'replace'; d.close(); };
      d.onclose = () => resolve(answer);
      d.showModal();
      $('di-ok').focus();
    });
    if (!mode) { status('Import cancelled.'); return; }
    const p = await writeImport(read, mode);
    view.project = p.id;
    keepAddress();
    await reload();
    status(`Imported ${p.name}: ${kindsText(c)}.`);
  }

  // ---------------------------------------------------------------- help popups
  const HELP = {
    import: `<b>Import…</b> reads a project file (<code>.rprj</code>) made by <b>Export</b>, from this or another browser, and adds the project here
      with all its songs, graphics and layers. If the project is already here, you choose between a copy and replacing it.`,
    export: `<b>Export…</b> saves the whole project as one <code>.rprj</code> file: a zip archive holding <code>minoarc-project.json</code>
      (the project and its file list) and every file, in <code>songs/</code>, <code>graphics/</code> and <code>layers/</code>. Any zip tool can open it.`,
    add: `<b>Add files…</b> copies songs (<code>.rsng</code>), graphics (<code>.rgfx</code>) and layers (<code>.rlay</code>) from disk into this project, each as a new file.
      You can also drop them on the page.`,
  };
  function showHelp(btn) {
    const pop = $('pop');
    if (!pop.hidden && pop.dataset.for === btn.dataset.help) { pop.hidden = true; return; }
    pop.innerHTML = HELP[btn.dataset.help];
    pop.dataset.for = btn.dataset.help;
    pop.hidden = false;
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
    pop.style.top = (r.bottom + 6 + h < innerHeight ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
  }
  document.addEventListener('click', (e) => {
    const q = e.target.closest('.q');
    if (q) { showHelp(q); return; }
    if (!e.target.closest('#pop')) $('pop').hidden = true;
    const dd = $('kinds');
    if (dd && dd.open && !e.target.closest('#kinds')) dd.open = false;
  });

  // ---------------------------------------------------------------- events
  const run = (f) => (...a) => Promise.resolve().then(() => f(...a)).catch(fail);
  $('new').onclick = run(askNewProject);
  $('import').onclick = () => $('import-file').click();
  $('import-file').onchange = run(async () => { const f = $('import-file').files[0]; $('import-file').value = ''; if (f) await askImport(f); });
  $('add-file').onchange = run(async () => {
    const list = [...$('add-file').files]; $('add-file').value = '';
    if (!current || !list.length) return;
    const r = await addFiles(current.id, list);
    await reload();
    status(`Added ${plural(r.added, 'file')} to ${current.name}.` + (r.skipped.length ? ` Left out (not .rsng, .rgfx or .rlay): ${r.skipped.join(', ')}.` : ''), r.skipped.length > 0);
  });
  $('search').value = view.search;
  $('search').oninput = () => { view.search = $('search').value; keepAddress(); drawList(); };
  $('plist').onclick = (e) => { const li = e.target.closest('li[data-id]'); if (li) select(li.dataset.id); };
  $('plist').onkeydown = (e) => {
    const li = e.target.closest('li[data-id]');
    if (!li) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(li.dataset.id); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? li.nextElementSibling : li.previousElementSibling;
      if (next && next.dataset.id) { next.focus(); select(next.dataset.id); }
    }
  };
  $('center').addEventListener('click', run(async (e) => {
    const b = e.target.closest('[data-act]');
    if (!b) return;
    const act = b.dataset.act, row = b.closest('tr[data-id]');
    if (act === 'new') return askNewProject();
    if (act === 'import') return $('import-file').click();
    if (act === 'rename') return askRename();
    if (act === 'export') return exportToDisk(current.id);
    if (act === 'delete-project') return askDeleteProject();
    if (act === 'add') return $('add-file').click();
    if (act === 'download' && row) {
      const f = files.find((x) => x.id === row.dataset.id);
      if (f) { download(f.bytes, f.fileName || f.name); status(`Downloaded ${f.fileName || f.name}.`); }
      return;
    }
    if (act === 'delete' && row) return askDeleteFile(row.dataset.id);
  }));
  $('center').addEventListener('change', (e) => {
    if (!e.target.closest('#kinds')) return;
    const ticked = [...document.querySelectorAll('#kinds input:checked')].map((i) => i.value);
    view.kinds = ticked.length === Object.keys(KINDS).length ? null : new Set(ticked);
    keepAddress();
    drawProject();
  });

  for (const [id, kind] of [['go-voices', 'song'], ['go-pixels', 'graphics'], ['h-voices', 'song'], ['h-pixels', 'graphics'], ['go-layers', 'layer'], ['h-layers', 'layer']]) $(id).href = appUrl(kind);
  const help = $('help');
  $('help-open').onclick = () => help.showModal();
  $('help-close').onclick = () => help.close();
  document.addEventListener('keydown', (e) => { if (e.key === 'F1') { e.preventDefault(); help.open ? help.close() : help.showModal(); } });

  // Dropping files: a project file is imported; songs, graphics and layers go into the open project.
  MinoarcFiles.onDrop(run(async (list) => {
    const proj = list.filter((f) => /\.(rprj|zip)$/i.test(f.name)), rest = list.filter((f) => !proj.includes(f));
    for (const f of proj) await askImport(f);
    if (rest.length) {
      if (!current) { status('Pick or make a project first, then drop songs, graphics and layers on it.', true); return; }
      const r = await addFiles(current.id, rest);
      await reload();
      status(`Added ${plural(r.added, 'file')} to ${current.name}.` + (r.skipped.length ? ` Left out (not .rsng, .rgfx or .rlay): ${r.skipped.join(', ')}.` : ''), r.skipped.length > 0);
    }
  }), { onEnter: () => { $('drop').hidden = false; }, onLeave: () => { $('drop').hidden = true; } });

  // Other tabs (Voices, Pixels, another studio) change the store: redraw.
  M.listen(() => reload());

  // ---------------------------------------------------------------- the API: document.minoarc.studio
  const fileInfo = (f) => ({ id: f.id, kind: f.kind, name: f.name, fileName: f.fileName, size: f.bytes ? f.bytes.length : 0, dirty: !!f.dirty, created: f.created, updated: f.updated });
  const toB64 = MinoarcBase64.bytesToBase64;                    // lib/base64.mjs
  const fromB64 = (s) => MinoarcBase64.base64ToBytes(s, 'data');
  const projectOf = async (id) => { const p = await M.getProject(id); if (!p) throw new Error(`There is no project ${id} in this browser.`); return p; };
  const fileOf = async (id) => { const f = await M.getFile(id); if (!f) throw new Error(`There is no file ${id} in this browser.`); return f; };

  // The tool table (lib/tools.mjs): the same tools for scripts in the console
  // and, through WebMCP, for AI agents in this browser.
  const S = MinoarcTools.schema;
  const ID = (what) => S.str(`The ${what}'s id: 8 letters and digits, as listProjects or getProject gives it.`, { maxLength: 64 });
  const NAME = S.str('A name, at most 120 characters.', { maxLength: 120 });
  const DATA = S.str('The bytes, as base64 (a data: URL works too).', { maxLength: 64 << 20 });
  const TOOLS = [
    { name: 'listProjects', title: 'List the projects', readOnly: true,
      description: 'The projects kept in this browser: each one\'s id, name, when it was made and changed, and how many files of each kind it holds. Start here.',
      inputSchema: S.obj({}),
      run: async () => ({ projects: await Promise.all((await M.listProjects()).map(async (p) => ({ id: p.id, name: p.name, created: p.created, updated: p.updated, files: await M.countFiles(p.id) }))) }) },
    { name: 'getProject', title: 'Get a project', readOnly: true,
      description: 'One project and its files: each file\'s id, kind (song, graphics or layer), name, file name, size, whether it has changes not saved to disk, and the address that opens it in its app.',
      inputSchema: S.obj({ id: ID('project') }, ['id']),
      run: async ({ id }) => {
        const p = await projectOf(id), list = (await M.listFiles(p.id)).sort((a, b) => a.created - b.created);
        return { id: p.id, name: p.name, created: p.created, updated: p.updated,
          files: list.map((f) => Object.assign(fileInfo(f), KINDS[f.kind] ? { url: appUrl(f.kind, p.id, f.id) } : {})) };
      } },
    { name: 'getFile', title: 'Get a file', readOnly: true,
      description: 'One file of a project with its bytes (a .rsng song, .rgfx graphics file or .rlay layer) as base64.',
      inputSchema: S.obj({ id: ID('file') }, ['id']),
      run: async ({ id }) => { const f = await fileOf(id); return Object.assign(fileInfo(f), { project: f.project, data: toB64(f.bytes || new Uint8Array(0)) }); } },
    { name: 'openProject', title: 'Show a project', readOnly: true, bare: true,
      description: 'Shows the project on this page, as clicking it in the list does. Changes nothing.',
      inputSchema: S.obj({ id: ID('project') }, ['id']),
      run: async ({ id }) => { await reload(); select(id); if (!current) throw new Error(`There is no project ${id} in this browser.`); return { id: current.id, name: current.name }; } },
    { name: 'newProject', title: 'Make a project',
      description: 'Makes a new, empty project in this browser and shows it. Voices, Pixels and Layers can then add songs, graphics and layers to it.',
      inputSchema: S.obj({ name: NAME }, ['name']),
      run: async ({ name }) => { const p = await newProject(name); return { id: p.id, name: p.name }; } },
    { name: 'renameProject', title: 'Rename a project',
      description: 'Gives a project a new name.',
      inputSchema: S.obj({ id: ID('project'), name: NAME }, ['id', 'name']),
      run: async ({ id, name }) => { const p = await M.renameProject(id, name.trim() || name); return { id: p.id, name: p.name }; } },
    { name: 'addFile', title: 'Add a file',
      description: 'Copies a song (.rsng), graphics file (.rgfx) or layer (.rlay) into a project as a new file. The kind comes from the file name\'s extension.',
      inputSchema: S.obj({ project: ID('project'), fileName: S.str('The file name, ending in .rsng, .rgfx or .rlay.', { maxLength: 120 }), data: DATA }, ['project', 'fileName', 'data']),
      run: async ({ project, fileName, data }) => {
        const p = await projectOf(project), kind = P.kindOfFileName(fileName);
        if (!kind) throw new Error(`${fileName} is not a song (.rsng), graphics file (.rgfx) or layer (.rlay).`);
        const name = fileName.replace(/\.[^.]+$/, '') || fileName;
        const f = await M.putFile({ project: p.id, kind, name, fileName: P.safeFileName(fileName, 'file' + KINDS[kind].ext), bytes: fromB64(data), dirty: false, view: {}, handle: null });
        return { id: f.id, kind, name, project: p.id, url: appUrl(kind, p.id, f.id) };
      } },
    { name: 'deleteFile', title: 'Delete a file',
      description: 'Deletes one file from its project in this browser. It cannot be undone: getFile first to keep a copy.',
      inputSchema: S.obj({ id: ID('file') }, ['id']),
      run: async ({ id }) => { const f = await fileOf(id); await M.deleteFile(f.id); return { id: f.id, deleted: true }; } },
    { name: 'deleteProject', title: 'Delete a project',
      description: 'Deletes a project and all its files from this browser. It cannot be undone: exportProject first to keep a copy.',
      inputSchema: S.obj({ id: ID('project') }, ['id']),
      run: async ({ id }) => {
        const p = await projectOf(id);
        await M.deleteProject(p.id);
        if (view.project === p.id) { view.project = ''; keepAddress(); }
        return { id: p.id, deleted: true };
      } },
    { name: 'exportProject', title: 'Export a project', readOnly: true,
      description: 'The whole project as one .rprj project file (a zip archive of its songs, graphics and layers), as base64, with the file name to save it under.',
      inputSchema: S.obj({ id: ID('project') }, ['id']),
      run: async ({ id }) => { const { project, bytes } = await exportBytes(id); return { fileName: P.projectFileName(project), size: bytes.length, data: toB64(bytes) }; } },
    { name: 'importProject', title: 'Import a project',
      description: 'Adds the project in a .rprj project file to this browser. When the project is already here, mode "copy" (the default) adds it as a copy with new ids; "replace" deletes the one here first.',
      inputSchema: S.obj({ data: DATA, mode: S.str('"copy" (default) or "replace".', { enum: ['copy', 'replace'] }) }, ['data']),
      run: async ({ data, mode }) => {
        M.persist();
        const read = await P.readProject(fromB64(data));
        const p = await writeImport(read, mode || 'copy');
        view.project = p.id; keepAddress();
        return { id: p.id, name: p.name, files: read.files.length, skipped: read.skipped };
      } },
  ];
  const api = MinoarcTools.makeToolApi({ tools: TOOLS, version: 1, app: 'studio',
    async transaction(name, run) { const out = await run(); await reload(); return out; } });
  api.webmcp = { form: null, tools: 0 };
  document.minoarc = document.minoarc || {};
  document.minoarc.studio = api;
  // WebMCP, where the browser has it (lib/webmcp.mjs): the same tools offered to AI agents.
  try {
    const w = MinoarcWebMcp.registerWebMcp(api, { window, navigator, document });
    api.webmcp = { form: w.form, tools: w.tools, unregister: w.unregister };
    if (w.form) {
      $('webmcp').textContent = `WebMCP: ${w.tools} tools`; $('webmcp').title = `AI agents in this browser can use the studio's tools (${w.form}): F1, Scripts.`; $('webmcp').hidden = false;
      w.ready.catch((e) => { api.webmcp.error = e.message; $('webmcp').textContent = 'WebMCP: registering failed'; $('webmcp').title = e.message; $('webmcp').classList.add('error'); });
    }
  } catch (e) { api.webmcp = { form: null, tools: 0, error: e.message }; }

  // ---------------------------------------------------------------- start
  M.open(() => status(MinoarcPage.NEWER_STORE, true))
    .then(() => reload())
    .then(() => {
      if (!ON_SITE) status(`Served from ${location.host || 'disk'}: these projects are this address's own, not the ones on minoarc.com; the Open links go to minoarc.com.`);
    })
    .catch((e) => status(`Cannot open the project store: ${e.message}`, true));
})();
