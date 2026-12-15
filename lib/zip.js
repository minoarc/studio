// SPDX-License-Identifier: GPL-3.0-only
// Minoarc zip: writes and reads plain .zip archives (stored or deflated
// entries, UTF-8 names, no zip64), with the browser's own CompressionStream,
// so it needs no library. Used for Minoarc project files (.rprj).
// Keep this file the same, byte for byte, in every Minoarc repository that
// uses it; the copy in the shared library folder is the one that is edited.
// A classic script: it sets globalThis.MinoarcZip. It runs in browsers and in
// Node 24 (import it once for its side effect).

(function () {
  'use strict';
  const MAX_ENTRY = 256 * 1024 * 1024;               // one entry, unpacked
  const MAX_TOTAL = 1024 * 1024 * 1024;              // the whole archive, unpacked

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(b) {
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }

  const utf8 = new TextEncoder(), fromUtf8 = new TextDecoder('utf-8', { fatal: true });

  // A date as the two 16-bit MS-DOS fields (local time, 2 s steps, 1980-2107).
  function dosTime(ms) {
    const d = new Date(ms), y = Math.min(2107, Math.max(1980, d.getFullYear()));
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
  }
  function fromDos(date, time) {
    return new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime();
  }

  async function pipe(bytes, stream, limit) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (limit !== undefined && n > limit) { reader.cancel().catch(() => {}); throw new Error('A zip entry is larger than it says.'); }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }
  const deflateRaw = (b) => pipe(b, new CompressionStream('deflate-raw'));
  const inflateRaw = (b, size) => pipe(b, new DecompressionStream('deflate-raw'), size);

  // entries: [{ name, bytes, date? }] → the .zip as a Uint8Array. Each entry is
  // deflated, or stored when deflating does not make it smaller.
  async function zip(entries) {
    const seen = new Set(), locals = [], centrals = [];
    let offset = 0;
    for (const e of entries) {
      const name = String(e.name);
      if (!name || seen.has(name)) throw new Error(`Zip entry name "${name}" is empty or used twice.`);
      seen.add(name);
      const data = e.bytes instanceof Uint8Array ? e.bytes : new Uint8Array(e.bytes);
      if (data.length > 0xfffffffe) throw new Error(`Zip entry ${name} is too large.`);
      const packed = data.length ? await deflateRaw(data) : data;
      const method = packed.length < data.length ? 8 : 0, body = method ? packed : data;
      const nameBytes = utf8.encode(name), crc = crc32(data), { time, date } = dosTime(e.date || Date.now());
      const local = new Uint8Array(30 + nameBytes.length), lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, method, true);
      lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true);
      lv.setUint32(18, body.length, true); lv.setUint32(22, data.length, true); lv.setUint16(26, nameBytes.length, true);
      local.set(nameBytes, 30);
      const central = new Uint8Array(46 + nameBytes.length), cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
      cv.setUint32(20, body.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);
      locals.push(local, body);
      centrals.push(central);
      offset += local.length + body.length;
    }
    const cdSize = centrals.reduce((n, c) => n + c.length, 0);
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, centrals.length, true); ev.setUint16(10, centrals.length, true);
    ev.setUint32(12, cdSize, true); ev.setUint32(16, offset, true);
    const parts = [...locals, ...centrals, end], out = new Uint8Array(offset + cdSize + 22);
    let at = 0;
    for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
  }

  // A .zip → [{ name, bytes, date }], folders left out. Throws on anything it
  // cannot read: another compression method, encryption, zip64, a bad CRC.
  async function unzip(input) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    let eocd = -1;
    for (let i = b.length - 22; i >= Math.max(0, b.length - 22 - 65535); i--)
      if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('This is not a zip file.');
    const count = v.getUint16(eocd + 10, true), cdOffset = v.getUint32(eocd + 16, true);
    if (count === 0xffff || cdOffset === 0xffffffff) throw new Error('Zip64 archives are not supported.');
    const out = [];
    let at = cdOffset, total = 0;
    for (let k = 0; k < count; k++) {
      if (at + 46 > b.length || v.getUint32(at, true) !== 0x02014b50) throw new Error('The zip directory is damaged.');
      const flags = v.getUint16(at + 8, true), method = v.getUint16(at + 10, true);
      const time = v.getUint16(at + 12, true), date = v.getUint16(at + 14, true), crc = v.getUint32(at + 16, true);
      const csize = v.getUint32(at + 20, true), usize = v.getUint32(at + 24, true);
      const nlen = v.getUint16(at + 28, true), xlen = v.getUint16(at + 30, true), clen = v.getUint16(at + 32, true);
      const local = v.getUint32(at + 42, true);
      const name = (flags & 0x0800 ? fromUtf8 : new TextDecoder('latin1')).decode(b.subarray(at + 46, at + 46 + nlen));
      at += 46 + nlen + xlen + clen;
      if (name.endsWith('/')) continue;
      if (flags & 1) throw new Error(`${name} is encrypted.`);
      if (method !== 0 && method !== 8) throw new Error(`${name} uses a compression this page cannot read (method ${method}).`);
      if (usize > MAX_ENTRY || (total += usize) > MAX_TOTAL) throw new Error(`${name} is too large to open here.`);
      if (local + 30 > b.length || v.getUint32(local, true) !== 0x04034b50) throw new Error(`The zip entry ${name} is damaged.`);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      if (start + csize > b.length) throw new Error(`The zip entry ${name} is cut short.`);
      const body = b.subarray(start, start + csize);
      const bytes = method === 8 ? await inflateRaw(body, usize) : body.slice();
      if (bytes.length !== usize || crc32(bytes) !== crc) throw new Error(`The zip entry ${name} is damaged (its check does not match).`);
      out.push({ name, bytes, date: fromDos(date, time) });
    }
    return out;
  }

  const isZip = (b) => b && b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 || b[2] === 5) && (b[3] === 4 || b[3] === 6);

  globalThis.MinoarcZip = { crc32, zip, unzip, isZip };
})();
