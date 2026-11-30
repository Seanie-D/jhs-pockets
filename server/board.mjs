// The JHS Pockets board, read by a guest: a person with no Agentic Pockets house.
//
// It reads the Pockets Hub share and returns every note and house card whose signature checks. A house has trust cards
// for the other houses' keys; a guest has none, so this reader trusts each key it finds on the share the first time it
// sees it, and pins it in the guest's own state folder. A key that changes after that is flagged, and that house's notes
// and card are held back until the guest removes the pin.
//
// It only reads the share. It writes only in its own state folder on the guest's computer.
// Plain Node and ssh-keygen; no other program and no package.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

/** The signing namespace of a note and a card (`ssh-keygen -Y`). */
const NAMESPACE = 'agentic-pockets-note';
/** A house's name: its owner's full name, lowercase words joined by underscores. */
const HOUSE = /^[a-z0-9]+(_[a-z0-9]+)*$/;
const THREAD = /^[0-9a-f]{16}$/;
const CITIZEN = /^[A-Za-z][A-Za-z0-9 ]{0,40}$/;
const MAX_BYTES = 64 * 1024;
const MAX_SIG_BYTES = 4 * 1024;
const MAX_KEY_BYTES = 4 * 1024;
const SIG_TIMEOUT_MS = 10 * 1000;
const MARKS = ['Up to date', 'Behind', 'Held by choice', 'Own changes'];
/** A field of a house card is a few plain words: no path, address, link or markup. */
const WORDS = /^[^/\\@~<>{}`|\r\n]{1,80}$/;

/** A file read once, as a plain file only (no link, never blocking), at most `max` bytes; else null. */
function readPlain(file, max) {
  let fd;
  try { fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK); } catch { return null; }
  try {
    if (!fs.fstatSync(fd).isFile()) return null;
    const buf = Buffer.alloc(max + 1);
    let got = 0, n;
    while (got < buf.length && (n = fs.readSync(fd, buf, got, buf.length - got, null)) > 0) got += n;
    return got > max ? null : buf.subarray(0, got);
  } catch { return null; } finally { fs.closeSync(fd); }
}

const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const ls = (d) => { try { return fs.readdirSync(d).filter((n) => !n.startsWith('.')).sort(); } catch { return []; } };

/** An ed25519 public key line: { key, fingerprint }, or null when it is not one such key. */
function keyOf(text) {
  const m = /^ssh-ed25519 ([A-Za-z0-9+/]+={0,2})(?: [^\n]*)?\n?$/.exec(text);
  if (!m) return null;
  const blob = Buffer.from(m[1], 'base64');
  if (blob.length !== 51 || blob.readUInt32BE(0) !== 11 || blob.subarray(4, 15).toString() !== 'ssh-ed25519' || blob.readUInt32BE(15) !== 32) return null;
  return { key: `ssh-ed25519 ${m[1]}`, fingerprint: `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}` };
}

/** ssh-keygen with a time limit: its output, or null on a failure or a time-out. */
function keygen(args, input) {
  try {
    return execFileSync('ssh-keygen', args, { input: input ?? undefined, stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'], timeout: SIG_TIMEOUT_MS, killSignal: 'SIGKILL' }).toString();
  } catch { return null; }
}

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '') || 'note';
const noteName = (written, from, subject) => `${written.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${from}-${slug(subject)}.md`;

const RELEASE_NO = /^\d{1,3}(\.\d{1,3}){0,3}$/;
const LATELY_LINE = /^[^/\\@~<>{}\[\]`|\r\n]{1,100}$/;
/** A card's "what changed lately": at most three releases, each a release number, a date and at most four plain lines. */
function latelyOk(l) {
  return Array.isArray(l) && l.length <= 3 && l.every((r) => r && RELEASE_NO.test(r.release) && /^\d{4}-\d{2}-\d{2}$/.test(r.date)
    && Array.isArray(r.lines) && r.lines.length <= 4 && r.lines.every((x) => typeof x === 'string' && LATELY_LINE.test(x)));
}
/** Whether release `a` is newer than release `b`. */
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); } return false; };

/** A house card's fields are whole and plain, or it is not shown. */
function cardOk(c, house) {
  const words = (v, empty = false) => (empty && v === '') || (typeof v === 'string' && WORDS.test(v));
  if (!c || typeof c !== 'object' || c.house !== house || !MARKS.includes(c.mark)) return false;
  if (typeof c.release !== 'string' || !RELEASE_NO.test(c.release) || typeof c.onHubSince !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(c.onHubSince)) return false;
  if (!words(c.person) || !words(c.accounts)) return false;
  if (!Array.isArray(c.citizens) || c.citizens.length > 30) return false;
  for (const x of c.citizens) {
    if (!words(x?.name) || !words(x?.job, true) || !words(x?.account)) return false;
    if (!Array.isArray(x?.connects) || x.connects.length > 12 || !x.connects.every((v) => words(v))) return false;
  }
  return Number.isInteger(c.personalCitizens) && c.personalCitizens >= 0 && c.personalCitizens <= 50;
}

/** The pins: each house's key fingerprint as first seen. A missing file is no pins yet; a file that cannot be read is
 *  null, and then no key is trusted (a broken pin must never read as first sight). */
function readPins(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return e.code === 'ENOENT' ? new Map() : null; }
  try {
    const p = JSON.parse(text);
    if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
    const pins = new Map();
    for (const [h, f] of Object.entries(p)) { if (typeof f !== 'string') return null; pins.set(h, f); }
    return pins;
  } catch { return null; }
}

/** A path with every link in its existing part followed: the real place it names, even when its end does not exist yet. */
function realPlace(p) {
  let head = path.resolve(p), tail = '';
  for (;;) {
    try { return path.join(fs.realpathSync(head), tail); } catch { /* not there yet: try its parent */ }
    const up = path.dirname(head);
    if (up === head) return path.resolve(p);
    tail = path.join(path.basename(head), tail); head = up;
  }
}

/** Whether `inner` is `outer` or inside it, links followed. */
const within = (inner, outer) => { const r = path.relative(realPlace(outer), realPlace(inner)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };

/**
 * The board as a guest sees it.
 * @param {{ share: string, state: string }} opts  `share`: where the Pockets Hub share opens on this computer.
 *   `state`: this plugin's own folder on this computer (pins, the signers list, the check cache).
 * @returns {{ open: boolean, houses: string[], threads: any[], cards: any[], changedKeys: string[], lately: any[] }}
 */
export function readGuestBoard(opts) {
  if (within(opts.state, opts.share)) throw new Error('The state folder is inside the share: this reader writes nothing on the share.');
  const out = { open: isDir(opts.share), houses: [], threads: [], cards: [], changedKeys: [], lately: [] };
  if (!out.open) return out;
  fs.mkdirSync(opts.state, { recursive: true, mode: 0o700 });

  // The keys: trusted on first sight, pinned; a changed key is flagged and its house held back.
  const pinsFile = path.join(opts.state, 'pins.json');
  const pins = readPins(pinsFile);
  const trusted = new Map();
  let pinned = false;
  for (const name of ls(path.join(opts.share, 'houses')).filter((f) => f.endsWith('.pub'))) {
    const h = name.slice(0, -4);
    if (!HOUSE.test(h)) continue;
    const bytes = readPlain(path.join(opts.share, 'houses', name), MAX_KEY_BYTES);
    const text = bytes?.toString('utf8');
    const k = text && !/[\x00-\x09\x0b-\x1f\x7f]/.test(text) ? keyOf(text) : null;
    if (!k) continue;
    out.houses.push(h);
    if (pins && !pins.has(h)) { pins.set(h, k.fingerprint); pinned = true; }
    if (pins?.get(h) === k.fingerprint) trusted.set(h, k.key);
    else out.changedKeys.push(h);
  }
  if (pinned) fs.writeFileSync(pinsFile, JSON.stringify(Object.fromEntries(pins), null, 2), { mode: 0o600 });
  const signers = path.join(opts.state, 'signers');
  const signerLines = [...trusted].map(([h, k]) => `${h} namespaces="${NAMESPACE}" ${k}\n`).join('');
  fs.writeFileSync(signers, signerLines, { mode: 0o600 });
  // A note's check holds only for the keys it was checked against: the cache is keyed by the trusted keys too.
  const keysId = createHash('sha256').update(signerLines).digest('hex').slice(0, 16);

  /** One file's signature, checked against the trusted keys: { from, text }, or null. */
  const signedBy = (file, house) => {
    const sig = readPlain(`${file}.sig`, MAX_SIG_BYTES), bytes = readPlain(file, MAX_BYTES);
    if (!sig || !bytes) return null;
    const dir = fs.mkdtempSync(path.join(opts.state, '.sig-'));
    try {
      const copy = path.join(dir, 'x.sig');
      fs.writeFileSync(copy, sig, { mode: 0o600 });
      let from = house;
      if (!from) {
        const names = keygen(['-Y', 'find-principals', '-f', signers, '-n', NAMESPACE, '-s', copy])?.trim().split('\n') ?? [];
        from = names.length === 1 && HOUSE.test(names[0]) ? names[0] : null;
        if (!from) return null;
      }
      if (!trusted.has(from)) return null;
      return keygen(['-Y', 'verify', '-f', signers, '-I', from, '-n', NAMESPACE, '-s', copy], bytes) === null ? null : { from, text: bytes.toString('utf8') };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  };

  // The notes, checked once each: a cache keyed by size and time, in the state folder.
  const cacheFile = path.join(opts.state, 'board-cache.json');
  let cache = {};
  try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch { /* none yet */ }
  const next = {};
  const threads = new Map();
  for (const to of ls(path.join(opts.share, 'inbox')).filter((h) => HOUSE.test(h))) {
    for (const name of ls(path.join(opts.share, 'inbox', to)).filter((f) => f.endsWith('.md'))) {
      const file = path.join(opts.share, 'inbox', to, name);
      let key;
      try { const a = fs.statSync(file), g = fs.statSync(`${file}.sig`); key = `${keysId}|${file}|${a.size}|${a.mtimeMs}|${g.size}|${g.mtimeMs}`; } catch { continue; }
      let n = cache[key];
      if (n === undefined) {
        n = null;
        const got = signedBy(file, null);
        const head = got && /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(got.text);
        const field = (k) => head ? new RegExp(`^${k}: (.*?)\\r?$`, 'm').exec(head[1])?.[1] : undefined;
        let subject = null;
        try { subject = JSON.parse(field('subject') ?? ''); } catch { /* no subject */ }
        const written = new Date(field('written') ?? '');
        const thread = field('thread'), citizen = field('citizen');
        if (got && head && field('from') === got.from && field('to') === to && typeof subject === 'string' && !Number.isNaN(written.getTime())
          && name === noteName(written, got.from, subject) && (thread === undefined || THREAD.test(thread)))
          n = { from: got.from, to, written: written.toISOString(), subject, citizen: citizen && CITIZEN.test(citizen) ? citizen : null,
            thread: thread ?? createHash('sha256').update(name).digest('hex').slice(0, 16), body: got.text.slice(head[0].length) };
      }
      next[key] = n;
      if (!n || !trusted.has(n.from)) continue;
      const id = `${[n.from, n.to].sort().join('|')}|${n.thread}`;
      if (!threads.has(id)) threads.set(id, []);
      threads.get(id).push(n);
    }
  }
  for (const notes of threads.values()) {
    notes.sort((a, b) => b.written.localeCompare(a.written));
    const first = notes.at(-1);
    out.threads.push({ thread: first.thread, from: first.from, to: first.to, newest: notes[0].written, notes });
  }
  out.threads.sort((a, b) => b.newest.localeCompare(a.newest));

  // The house cards, each signed by its own house.
  for (const name of ls(path.join(opts.share, 'houses')).filter((f) => f.endsWith('.json'))) {
    const h = name.slice(0, -5);
    if (!HOUSE.test(h) || !trusted.has(h)) continue;
    const got = signedBy(path.join(opts.share, 'houses', name), h);
    if (!got) continue;
    try {
      const c = JSON.parse(got.text);
      if (!cardOk(c, h)) continue;
      if ('lately' in c && !latelyOk(c.lately)) delete c.lately;
      out.cards.push(c);
    } catch { /* not a card */ }
  }
  // What changed lately: the list on the card with the newest release (each house's card carries its own changelog's).
  // A newest card whose list was not plain shows none: no older list stands in for it.
  let best = null;
  for (const c of out.cards) if (RELEASE_NO.test(c.release ?? '') && (!best || newer(c.release, best.release))) best = c;
  out.lately = best?.lately ?? [];
  try { fs.writeFileSync(`${cacheFile}.tmp`, JSON.stringify(next), { mode: 0o600 }); fs.renameSync(`${cacheFile}.tmp`, cacheFile); } catch { /* checked again next time */ }
  return out;
}
