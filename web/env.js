// What src/db.js expects from Node, provided in the browser: node:sqlite on top of sql.js (SQLite
// compiled to WebAssembly), and the two data files it reads while seeding. platform.js fills `env`
// before the store is created; the build wraps src/db.js and src/schema.js into store.js around it.
export const env = { open: null, files: {} };

const norm = (v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v);

class Statement {
  constructor(raw, sql) { this.raw = raw; this.sql = sql; }
  rows(p, first) {
    const st = this.raw.prepare(this.sql);
    try {
      st.bind(p.map(norm));
      const out = [];
      while (st.step()) { out.push(st.getAsObject()); if (first) break; }
      return out;
    } finally { st.free(); }
  }
  all(...p) { return this.rows(p, false); }
  get(...p) { return this.rows(p, true)[0]; }
  run(...p) {
    this.raw.run(this.sql, p.map(norm));
    const changes = this.raw.getRowsModified();
    const lastInsertRowid = this.raw.exec('SELECT last_insert_rowid()')[0].values[0][0];
    return { changes, lastInsertRowid };
  }
}

export class DatabaseSync {
  constructor(file) { this.raw = env.open(file); }
  exec(sql) { this.raw.exec(sql); }
  prepare(sql) { return new Statement(this.raw, sql); }
  close() { this.raw.close(); }
}

const fs = {
  readFileSync(p) { if (!(p in env.files)) throw new Error('Missing bundled file: ' + p); return env.files[p]; },
  rmSync() {},
};
const path = {
  join: (...a) => a.filter(Boolean).join('/').replace(/\/+/g, '/'),
  dirname: (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '.'),
};
export const nodeRequire = (name) => {
  if (name === 'node:sqlite') return { DatabaseSync };
  if (name === 'node:fs') return fs;
  if (name === 'node:path') return path;
  throw new Error('Not available in the browser: ' + name);
};
