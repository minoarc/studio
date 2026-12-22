# Minoarc project files (.rprj)

A `.rprj` file is one whole browser project (see the shared contract,
`docs/projects.md` in the library) packed into a plain zip archive. The studio
writes it with **Export** and reads it with **Import**. Any zip tool can open it.

```
Space game.rprj
├── minoarc-project.json      the project and its file list
├── songs/title.rsng          kind "song"     (Voices)
├── songs/boss.rsng
├── graphics/hero.rgfx        kind "graphics" (Pixels)
└── layers/ground.rlay        kind "layer"    (Layers)
```

Files of a kind the studio does not know are kept in a folder named after
the kind, so a newer page's files survive a trip through an older studio.

## minoarc-project.json

```json
{
  "format": "minoarc-project",
  "version": 1,
  "exported": 1797321489469,
  "by": "Minoarc studio",
  "project": { "id": "qvvsrpbo", "name": "Space game", "created": 1797321489469, "updated": 1797321489482 },
  "files": [
    { "id": "7mwd4c1z", "kind": "song", "name": "Title theme", "fileName": "title.rsng",
      "path": "songs/title.rsng", "view": {}, "created": 1797321489470, "updated": 1797321489471 }
  ]
}
```

| field | meaning |
|---|---|
| `format`, `version` | always `"minoarc-project"`; version 1. A reader refuses a newer version. |
| `project` | the store's project record (`id`, `name`, `created`, `updated`) |
| `files[]` | each file record of the store without `bytes`, `dirty` and `handle`, plus `path`: where its bytes are in the archive |

The bytes of each file are exactly the file as saved to disk (`.rsng`, `.rgfx`, `.rlay`).
A disk handle (`handle`) is never exported; `dirty` is cleared on import.

## Import

- The project keeps its id when this browser has no project with that id, so
  links such as `?project=<id>` keep working on the new machine.
- When the id is taken, the person chooses: **Import as a copy** (new ids,
  name with " (copy)") or **Replace the one here** (the old project and all its
  files are deleted first).
- Names, file names, kinds and ids are checked; a bad id is replaced with a new
  one, folders are stripped from file names, and archive entries that are not
  listed are left out and named in the dialog.

## Code

`src/rprj.js` (`MinoarcProjectFile`) reads and writes the format; it uses
`lib/zip.js` (`MinoarcZip`) from the shared library, which uses the browser's
own `CompressionStream` and needs no package.
