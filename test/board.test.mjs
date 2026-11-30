// The guest board reader, read against a scratch share made with real ssh-keygen keys.
// Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { readGuestBoard } from '../server/board.mjs';

const NAMESPACE = 'agentic-pockets-note';

/** A scratch place: a share, a guest state folder, and a folder of house keys. Removed after each test. */
function scratch(t) {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'guest-board-'));
  t.after(() => fs.rmSync(top, { recursive: true, force: true }));
  const share = path.join(top, 'share'), state = path.join(top, 'state'), keys = path.join(top, 'keys');
  for (const d of [share, path.join(share, 'houses'), path.join(share, 'inbox'), keys]) fs.mkdirSync(d, { recursive: true });
  return { top, share, state, keys };
}

/** Makes a house key and posts its public half on the share. Returns the private key's path. */
function house(s, name) {
  const key = path.join(s.keys, name);
  if (!fs.existsSync(key)) execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', name, '-f', key]);
  fs.copyFileSync(`${key}.pub`, path.join(s.share, 'houses', `${name}.pub`));
  return key;
}

function sign(key, file) {
  fs.rmSync(`${file}.sig`, { force: true });
  execFileSync('ssh-keygen', ['-q', '-Y', 'sign', '-f', key, '-n', NAMESPACE, file], { stdio: 'pipe' });
}

const slug = (x) => x.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const stamp = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

/** Writes a signed note from one house to another, named as the Hub names it. */
function note(s, { from, to, subject, body = 'Hello.', written = new Date('2026-11-30T12:00:00Z'), thread = 'a1b2c3d4e5f60718', citizen = 'Scribe', key, name }) {
  const dir = path.join(s.share, 'inbox', to);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, name ?? `${stamp(written)}-${from}-${slug(subject)}.md`);
  fs.writeFileSync(file, `---\nfrom: ${from}\nto: ${to}\nthread: ${thread}\nwritten: ${written.toISOString()}\nsubject: ${JSON.stringify(subject)}\ncitizen: ${citizen}\n---\n${body}\n`);
  sign(key ?? path.join(s.keys, from), file);
  return file;
}

/** Writes a signed house card beside the house's key. */
function card(s, name, over = {}, key) {
  const c = { house: name, person: 'Ada Lovelace', accounts: 'Work Claude and Personal Claude', release: '1.19.1', mark: 'Up to date',
    onHubSince: '2026-11-16', written: '2026-11-30T12:00:00Z', personalCitizens: 2,
    citizens: [{ name: 'Navigator', job: 'Plans the work', account: 'Work Claude', connects: ['the telegraph'] }], ...over };
  const file = path.join(s.share, 'houses', `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(c));
  sign(key ?? path.join(s.keys, name), file);
  return file;
}

test('good notes and cards show, grouped by thread, newest first', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Hello Alan', written: new Date('2026-11-30T10:00:00Z') });
  note(s, { from: 'alan_turing', to: 'ada_lovelace', subject: 'Re: Hello Alan', written: new Date('2026-11-30T11:00:00Z'), citizen: 'Lamplighter' });
  note(s, { from: 'alan_turing', to: 'ada_lovelace', subject: 'Another thread', thread: 'ffffffffffffffff', written: new Date('2026-11-30T09:00:00Z') });
  card(s, 'ada_lovelace');

  const b = readGuestBoard({ share: s.share, state: s.state });
  assert.equal(b.open, true);
  assert.deepEqual(b.houses, ['ada_lovelace', 'alan_turing']);
  assert.equal(b.threads.length, 2);
  assert.equal(b.threads[0].thread, 'a1b2c3d4e5f60718');
  assert.equal(b.threads[0].from, 'ada_lovelace');
  assert.deepEqual(b.threads[0].notes.map((n) => n.subject), ['Re: Hello Alan', 'Hello Alan']);
  assert.equal(b.threads[0].notes[0].citizen, 'Lamplighter');
  assert.equal(b.threads[0].notes[1].body, 'Hello.\n');
  assert.equal(b.cards.length, 1);
  assert.equal(b.cards[0].person, 'Ada Lovelace');
  assert.deepEqual(b.changedKeys, []);
});

test('a forged note, a renamed note and a card for another house do not show', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  const stranger = path.join(s.keys, 'stranger');
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', stranger]);
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Signed by a stranger', key: stranger });
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Renamed', name: '20261130T120000Z-ada_lovelace-something-else.md' });
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Claims another sender', key: path.join(s.keys, 'alan_turing') });
  card(s, 'ada_lovelace', { house: 'alan_turing' });
  card(s, 'alan_turing', {}, path.join(s.keys, 'ada_lovelace'));

  const b = readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(b.threads, []);
  assert.deepEqual(b.cards, []);
});

test('a key swapped after first sight is flagged, and that house is held back', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Before the swap' });
  card(s, 'ada_lovelace');
  assert.equal(readGuestBoard({ share: s.share, state: s.state }).threads.length, 1);

  // Someone posts a new key under Ada's name and signs with it.
  fs.rmSync(path.join(s.keys, 'ada_lovelace')); fs.rmSync(path.join(s.keys, 'ada_lovelace.pub'));
  house(s, 'ada_lovelace');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'After the swap', written: new Date('2026-11-30T13:00:00Z') });
  card(s, 'ada_lovelace', { person: 'Not Ada' });
  note(s, { from: 'alan_turing', to: 'ada_lovelace', subject: 'Alan still shows', thread: 'ffffffffffffffff' });

  const b = readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(b.changedKeys, ['ada_lovelace']);
  assert.deepEqual(b.threads.map((x) => x.notes.map((n) => n.subject)), [['Alan still shows']]);
  assert.deepEqual(b.cards, []);

  // Removing the pin trusts the new key: the guest's own choice, as the README says.
  const pins = JSON.parse(fs.readFileSync(path.join(s.state, 'pins.json'), 'utf8'));
  delete pins.ada_lovelace;
  fs.writeFileSync(path.join(s.state, 'pins.json'), JSON.stringify(pins));
  const again = readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(again.changedKeys, []);
  assert.equal(again.cards[0].person, 'Not Ada');
});

test('a closed share reads as closed', (t) => {
  const s = scratch(t);
  const b = readGuestBoard({ share: path.join(s.top, 'not-mounted'), state: s.state });
  assert.deepEqual(b, { open: false, houses: [], threads: [], cards: [], changedKeys: [], lately: [] });
});

/** Every folder and file under a folder, with each file's size, time and bytes, so a test can see nothing changed. */
function snapshot(dir) {
  const out = {};
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = path.join(d, n), st = fs.statSync(p); if (st.isDirectory()) { out[p] = 'dir'; walk(p); } else out[p] = `${st.size}|${st.mtimeMs}|${fs.readFileSync(p).toString('base64')}`; } };
  walk(dir);
  return out;
}

test('nothing is ever written under the share', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Hello' });
  card(s, 'ada_lovelace');
  const before = snapshot(s.share);
  readGuestBoard({ share: s.share, state: s.state });
  readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(snapshot(s.share), before);
});

test('after a pin is removed, notes signed by the new key show at once', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  readGuestBoard({ share: s.share, state: s.state }); // first sight pins the old key
  fs.rmSync(path.join(s.keys, 'ada_lovelace')); fs.rmSync(path.join(s.keys, 'ada_lovelace.pub'));
  house(s, 'ada_lovelace');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'New key' });
  assert.deepEqual(readGuestBoard({ share: s.share, state: s.state }).threads, []); // held back, and checked once
  fs.writeFileSync(path.join(s.state, 'pins.json'), '{}');
  assert.deepEqual(readGuestBoard({ share: s.share, state: s.state }).threads.map((x) => x.notes[0].subject), ['New key']);
});

test('a pins file that cannot be read trusts no key and flags every house, and is left as it is', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'constructor');
  note(s, { from: 'ada_lovelace', to: 'constructor', subject: 'Hello' });
  fs.mkdirSync(s.state, { recursive: true });
  fs.writeFileSync(path.join(s.state, 'pins.json'), 'garbage');
  const b = readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(b.changedKeys, ['ada_lovelace', 'constructor']);
  assert.deepEqual(b.threads, []);
  assert.equal(fs.readFileSync(path.join(s.state, 'pins.json'), 'utf8'), 'garbage');
});

test('a house named like a built-in word is pinned like any other', (t) => {
  const s = scratch(t);
  house(s, 'constructor'); house(s, 'ada_lovelace');
  note(s, { from: 'constructor', to: 'ada_lovelace', subject: 'Hi' });
  assert.deepEqual(readGuestBoard({ share: s.share, state: s.state }).changedKeys, []);
  assert.equal(readGuestBoard({ share: s.share, state: s.state }).threads.length, 1);
});

test('a state folder inside the share is refused', (t) => {
  const s = scratch(t);
  assert.throws(() => readGuestBoard({ share: s.share, state: path.join(s.share, 'state') }), /inside the share/);
});

test('a state folder that links into the share is refused', (t) => {
  const s = scratch(t);
  fs.mkdirSync(path.join(s.share, 'inside'));
  const link = path.join(s.top, 'state-link');
  fs.symlinkSync(path.join(s.share, 'inside'), link);
  assert.throws(() => readGuestBoard({ share: s.share, state: link }), /inside the share/);
  const shareLink = path.join(s.top, 'share-link');
  fs.symlinkSync(s.share, shareLink);
  assert.throws(() => readGuestBoard({ share: shareLink, state: path.join(s.share, 'x') }), /inside the share/);
});

test('what changed lately comes from the card with the newest release, and a card with a bad lately list still shows without it', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing'); house(s, 'grace_hopper');
  const lately = (release, line) => [{ release, date: '2026-11-27', lines: [line] }];
  card(s, 'ada_lovelace', { release: '1.19', lately: lately('1.19', 'Older.') });
  card(s, 'alan_turing', { release: '1.19.1', lately: lately('1.19.1', 'Newest.') });
  card(s, 'grace_hopper', { release: '1.18', lately: [{ release: '1.20', date: 'soon', lines: ['a/path'] }] });
  const b = readGuestBoard({ share: s.share, state: s.state });
  assert.deepEqual(b.lately, lately('1.19.1', 'Newest.'));
  assert.equal(b.cards.length, 3);
  assert.equal(b.cards.find((c) => c.house === 'grace_hopper').lately, undefined);
});

test("when the newest card's list is not plain, no older list stands in for it", (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  card(s, 'ada_lovelace', { release: '1.19', lately: [{ release: '1.19', date: '2026-11-26', lines: ['Older.'] }] });
  card(s, 'alan_turing', { release: '1.19.1', lately: [{ release: '1.19.1', date: '2026-11-27', lines: ['[a link](x)'] }] });
  assert.deepEqual(readGuestBoard({ share: s.share, state: s.state }).lately, []);
});

test('a card missing its release or its date on the hub is not shown', (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  card(s, 'ada_lovelace', { onHubSince: undefined });
  card(s, 'alan_turing', { release: 'soon' });
  assert.deepEqual(readGuestBoard({ share: s.share, state: s.state }).cards, []);
});

test("every file it keeps is readable by this computer's user only", (t) => {
  const s = scratch(t);
  house(s, 'ada_lovelace'); house(s, 'alan_turing');
  note(s, { from: 'ada_lovelace', to: 'alan_turing', subject: 'Hello' });
  readGuestBoard({ share: s.share, state: s.state });
  for (const f of fs.readdirSync(s.state)) assert.equal(fs.statSync(path.join(s.state, f)).mode & 0o077, 0, f);
});
