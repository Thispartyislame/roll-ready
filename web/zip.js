// ZIP files in the browser, in the same format as src/zip.js, so a backup made on a computer
// restores on an iPad and the other way round. Writing stores files as they are (pictures and audio
// are compressed already); reading also handles deflated entries, which the desktop app writes.
const TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const MAX = 0xfffffff0;

// entries: [{ name, data: Uint8Array | Blob }] → Blob
export async function makeZip(entries) {
  const parts = []; const central = []; let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const e of entries) {
    const data = e.data instanceof Uint8Array ? e.data : new Uint8Array(await e.data.arrayBuffer());
    const name = new TextEncoder().encode(e.name);
    const head = new DataView(new ArrayBuffer(30));
    head.setUint32(0, 0x04034b50, true); head.setUint16(4, 20, true); head.setUint16(6, 0x0800, true); head.setUint16(8, 0, true);
    head.setUint16(10, time, true); head.setUint16(12, date, true); head.setUint32(14, crc32(data), true);
    head.setUint32(18, data.length, true); head.setUint32(22, data.length, true); head.setUint16(26, name.length, true);
    central.push({ head, name, offset });
    parts.push(head, name, data);
    offset += 30 + name.length + data.length;
    if (offset >= MAX) throw new Error('This backup is too large for one file.');
  }
  let size = 0;
  for (const c of central) {
    const rec = new DataView(new ArrayBuffer(46));
    rec.setUint32(0, 0x02014b50, true); rec.setUint16(4, 20, true);
    new Uint8Array(rec.buffer).set(new Uint8Array(c.head.buffer, 4, 26), 6);
    rec.setUint32(42, c.offset, true);
    parts.push(rec, c.name); size += 46 + c.name.length;
  }
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, central.length, true); end.setUint16(10, central.length, true);
  end.setUint32(12, size, true); end.setUint32(16, offset, true);
  parts.push(end);
  return new Blob(parts, { type: 'application/zip' });
}

async function inflate(bytes) {
  if (typeof DecompressionStream !== 'function') throw new Error('This browser can\'t open compressed backups. Update iOS or Safari and try again.');
  const s = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

// → { names, read(name): Promise<Uint8Array> }
export async function readZip(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer()); const v = new DataView(buf.buffer);
  let at = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (v.getUint32(i, true) === 0x06054b50) { at = i; break; }
  if (at < 0) throw new Error('That file isn\'t a Roll Ready backup.');
  const count = v.getUint16(at + 10, true); let p = v.getUint32(at + 16, true);
  const entries = new Map();
  for (let n = 0; n < count && p + 46 <= buf.length; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const nlen = v.getUint16(p + 28, true), elen = v.getUint16(p + 30, true), clen = v.getUint16(p + 32, true);
    entries.set(new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen)),
      { method: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), csize: v.getUint32(p + 20, true), offset: v.getUint32(p + 42, true) });
    p += 46 + nlen + elen + clen;
  }
  return {
    names: [...entries.keys()],
    async read(name) {
      const e = entries.get(name); if (!e) throw new Error('Missing from the backup: ' + name);
      const start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true);
      const body = buf.subarray(start, start + e.csize);
      const data = e.method === 8 ? await inflate(body) : e.method === 0 ? body.slice() : null;   // a copy, not a view that would keep the whole zip alive
      if (!data) throw new Error('The backup uses a kind of compression this app can\'t read.');
      if (crc32(data) !== e.crc) throw new Error('The backup file is damaged (' + name + ').');
      return data;
    },
  };
}
