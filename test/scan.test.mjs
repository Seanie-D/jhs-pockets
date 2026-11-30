// The publish scan: this repo holds view code only. It fails on anything that looks like where a house keeps its things
// or who is in it: a house name (a person's full name joined by underscores), an address or hostname, a home-folder
// path, an email, a key or a token. The README says what the repo holds and what it never holds.
// Run: node --test test/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

/** Words that look like a house name but are not one: code words, and the made-up houses the tests use. */
const NOT_HOUSES = new Set(['node_modules', 'child_process', 'snake_case_name', 'ada_lovelace', 'alan_turing', 'grace_hopper']);

const RULES = [
  { name: 'a house name', re: /\b[a-z]+_[a-z]+(?:_[a-z]+)*\b/g, keep: (m) => !NOT_HOUSES.has(m) },
  { name: 'an IP address', re: /\b(?:\d{1,3}\.){3}\d{1,3}\b/g },
  { name: 'a hostname or address', re: /\b[a-z0-9-]+\.(?:local|lan|internal|ts\.net|tail[0-9a-f]+\.ts\.net)\b/gi },
  { name: 'a network share address', re: /\b(?:smb|afp|nfs):\/\/\S+/gi },
  { name: 'a home-folder or mount path', re: /(?:\/home\/|\/Users\/|\/Volumes\/|~\/)[A-Za-z0-9._-]+/g, keep: (m) => m !== '~/.jhs-pockets' },
  { name: 'an email address', re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, keep: (m) => !/@users\.noreply\.github\.com$/.test(m) },
  { name: 'a private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'a public key', re: /\bssh-(?:ed25519|rsa) AAAA[A-Za-z0-9+/]{20,}/g },
  { name: 'a token', re: /\b(?:ghp_|github_pat_|sk-|xox[abpr]-)[A-Za-z0-9_-]{10,}/g },
];

/** Every finding in one text, as "<rule>: <match>". */
export function scanText(text) {
  const found = [];
  for (const r of RULES) for (const m of text.matchAll(r.re)) if (!r.keep || r.keep(m[0])) found.push(`${r.name}: ${m[0]}`);
  return found;
}

/** The files this repo publishes: everything git tracks, less the lock file (package names and hashes only) and this
 *  file, whose planted examples are made up on purpose. */
function published() {
  return execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => f && f !== 'package-lock.json' && f !== 'test/scan.test.mjs');
}

test('the published files hold no house name, address, path, email, key or token', () => {
  const found = [];
  for (const f of published()) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const x of scanText(f === 'shared/portraits.ts' ? text.replace(/"png": "data:image\/png;base64,[^"]*"/g, '') : text)) found.push(`${f}: ${x}`);
  }
  assert.deepEqual(found, []);
});

test('the scan catches a planted house name, address and key', () => {
  assert.deepEqual(scanText('from john_smith'), ['a house name: john_smith']);
  assert.deepEqual(scanText('at 10.0.0.12'), ['an IP address: 10.0.0.12']);
  assert.deepEqual(scanText('on nas.local'), ['a hostname or address: nas.local']);
  assert.deepEqual(scanText('open smb://nas/Share'), ['a network share address: smb://nas/Share']);
  assert.deepEqual(scanText('in /Volumes/Share'), ['a home-folder or mount path: /Volumes/Share']);
  assert.equal(scanText('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIExampleExampleExample').length, 1);
  assert.equal(scanText('-----BEGIN OPENSSH PRIVATE KEY-----').length, 1);
  assert.deepEqual(scanText('ada_lovelace and node_modules'), []);
});

test('the "Sean" in the code is only the approved Join now line', () => {
  const hits = [];
  for (const f of published()) {
    for (const line of fs.readFileSync(path.join(root, f), 'utf8').split('\n')) if (/\bSean\b/.test(line)) hits.push(`${f}: ${line.trim()}`);
  }
  assert.deepEqual(hits, ['client/view.tsx: <Text style={s.muted}>To take part fully today, install Agentic Pockets — ask Sean.</Text>']);
});
