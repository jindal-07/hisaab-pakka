'use strict';
/**
 * Tiny JSON-file store with a SHA-256 hash chain.
 * Every entry stores prevHash and hash = sha256(prevHash + canonical(entry)),
 * so editing or deleting any past entry breaks verification.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { nameKey, isoDate } = require('./parser');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
const GENESIS = '0'.repeat(64);

const HASHED_FIELDS = ['id', 'seq', 'type', 'employer', 'site', 'date', 'hours', 'rate', 'dayFraction', 'paid', 'advance', 'amount',
  'transcript', 'audioSha', 'geo', 'createdAt', 'source', 'prevHash'];

function sha256(s) { return crypto.createHash('sha256').update(s).digest('hex'); }
function canonical(entry) {
  const o = {};
  for (const k of HASHED_FIELDS) o[k] = entry[k] === undefined ? null : entry[k];
  return JSON.stringify(o);
}
function computeHash(entry) { return sha256(entry.prevHash + canonical(entry)); }

let db = null;

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
}

function save() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function load() {
  ensureDirs();
  if (fs.existsSync(DB_FILE)) {
    try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); return db; }
    catch (e) { console.warn('db.json unreadable, reseeding:', e.message); }
  }
  seed();
  return db;
}

function append(partial) {
  const prev = db.entries[db.entries.length - 1];
  const entry = {
    id: crypto.randomUUID(),
    seq: db.entries.length + 1,
    type: partial.type || 'work',
    employer: partial.employer || null,
    site: partial.site || null,
    date: partial.date || isoDate(new Date()),
    hours: partial.hours ?? null,
    rate: partial.rate ?? null,
    dayFraction: partial.dayFraction ?? (partial.type === 'payment' ? null : 1),
    paid: partial.paid ?? 0,
    advance: partial.advance ?? 0,
    amount: partial.amount ?? null,
    transcript: partial.transcript || null,
    audioSha: partial.audioSha || null,
    audioFile: partial.audioFile || null,
    geo: partial.geo || null,
    createdAt: partial.createdAt || new Date().toISOString(),
    source: partial.source || 'voice',
    prevHash: prev ? prev.hash : GENESIS,
  };
  entry.hash = computeHash(entry);
  db.entries.push(entry);
  save();
  return entry;
}

function saveAudio(id, base64, mime) {
  if (!base64) return { audioFile: null, audioSha: null };
  const buf = Buffer.from(base64, 'base64');
  if (!buf.length || buf.length > 5 * 1024 * 1024) return { audioFile: null, audioSha: null };
  const ext = /ogg/.test(mime || '') ? 'ogg' : /mp4|m4a|aac/.test(mime || '') ? 'm4a' : /wav/.test(mime || '') ? 'wav' : 'webm';
  const file = `${id}.${ext}`;
  fs.writeFileSync(path.join(AUDIO_DIR, file), buf);
  return { audioFile: file, audioSha: sha256(buf) };
}

function verify() {
  let prevHash = GENESIS;
  for (const e of db.entries) {
    if (e.prevHash !== prevHash || computeHash(e) !== e.hash) return { ok: false, count: db.entries.length, brokenAt: e.seq };
    prevHash = e.hash;
  }
  return { ok: true, count: db.entries.length, brokenAt: null };
}

function employers() {
  const seen = new Map();
  for (const e of db.entries) if (e.employer && !seen.has(nameKey(e.employer))) seen.set(nameKey(e.employer), e.employer);
  return [...seen.values()];
}

function sameEmployer(a, b) { return a && b && nameKey(a) === nameKey(b); }

function balanceFor(employer) {
  const rows = db.entries.filter((e) => sameEmployer(e.employer, employer));
  let earned = 0, received = 0, days = 0;
  for (const e of rows) {
    if (e.type === 'work') { earned += (e.rate || 0) * (e.dayFraction ?? 1); received += (e.paid || 0) + (e.advance || 0); days += e.dayFraction ?? 1; }
    else if (e.type === 'payment') received += e.amount || 0;
  }
  return { employer, earned, received, due: earned - received, days, entries: rows.length };
}

function balances() {
  const list = employers().map(balanceFor);
  const total = list.reduce((a, b) => ({ earned: a.earned + b.earned, received: a.received + b.received, due: a.due + b.due }), { earned: 0, received: 0, due: 0 });
  return { list, total };
}

function weekly(today = new Date()) {
  const from = new Date(today); from.setDate(from.getDate() - 6);
  const fromIso = isoDate(from);
  let earned = 0, received = 0;
  const workDates = new Set();
  for (const e of db.entries) {
    if (e.date < fromIso) continue;
    if (e.type === 'work') { earned += (e.rate || 0) * (e.dayFraction ?? 1); received += (e.paid || 0) + (e.advance || 0); workDates.add(e.date); }
    else if (e.type === 'payment') received += e.amount || 0;
  }
  return { earned, received, days: workDates.size, from: fromIso };
}

function setProfile(p) { db.profile = { ...db.profile, ...p }; save(); return db.profile; }

function seed() {
  db = { profile: { name: 'रमेश', city: 'दिल्ली', state: 'Delhi', onboarded: true, demo: true }, entries: [] };
  const today = new Date();
  const day = (n) => { const d = new Date(today); d.setDate(d.getDate() - n); return d; };
  const at = (n, h) => { const d = day(n); d.setHours(h, 12, 0, 0); return d.toISOString(); };
  const rows = [
    [9, { employer: 'वर्मा', site: 'Dwarka', hours: 8, rate: 750, paid: 750, transcript: 'वर्मा जी की द्वारका साइट पे 8 घंटे काम किया 750 तय हुआ 750 मिला' }],
    [8, { employer: 'वर्मा', site: 'Dwarka', hours: 8, rate: 750, paid: 750, transcript: 'आज भी वर्मा जी के यहाँ काम किया 750 तय 750 मिला' }],
    [6, { employer: 'शर्मा', site: 'Sector 62', hours: 9, rate: 500, advance: 200, transcript: 'शर्मा ठेकेदार की साइट पे काम किया सेक्टर 62 9 घंटे 500 तय हुआ 200 एडवांस मिला' }],
    [5, { employer: 'शर्मा', site: 'Sector 62', hours: 8, rate: 500, transcript: 'शर्मा जी के यहाँ 8 घंटे काम किया 500 तय पैसे बाद में देंगे' }],
    [4, { employer: 'शर्मा', site: 'Sector 62', hours: 8, rate: 500, paid: 100, transcript: 'शर्मा जी के यहाँ काम किया 500 तय 100 मिला' }],
    [3, { employer: 'शर्मा', site: 'Sector 62', hours: 10, rate: 500, transcript: 'शर्मा जी 10 घंटे काम करवाया 500 तय कुछ नहीं मिला' }],
    [2, { type: 'payment', employer: 'शर्मा', amount: 300, transcript: 'शर्मा जी ने आज 300 दिए' }],
    [2, { employer: 'शर्मा', site: 'Sector 62', hours: 8, rate: 500, transcript: 'आज शर्मा जी के यहाँ 8 घंटे 500 तय' }],
    [1, { employer: 'वर्मा', site: 'Dwarka', hours: 4, rate: 750, dayFraction: 0.5, paid: 375, transcript: 'वर्मा जी के यहाँ आधा दिन काम किया 375 मिला' }],
  ];
  db.entries = [];
  for (const [n, r] of rows) append({ ...r, date: isoDate(day(n)), createdAt: at(n, 19), source: 'seed' });
  save();
}

function reset() {
  ensureDirs();
  for (const f of fs.readdirSync(AUDIO_DIR)) fs.unlinkSync(path.join(AUDIO_DIR, f));
  seed();
  return db;
}

module.exports = {
  load, append, saveAudio, verify, employers, balanceFor, balances, weekly, setProfile, reset,
  get db() { return db; }, AUDIO_DIR, sameEmployer,
};
