'use strict';
const path = require('path');
const fs = require('fs');
const express = require('express');
const parser = require('./lib/parser');
const store = require('./lib/store');
const llm = require('./lib/llm');
const stt = require('./lib/stt');
const minwage = require('./lib/minwage.json');

const PORT = Number(process.env.PORT) || 3000;
const HELPLINE = process.env.HELPLINE_NUMBER || '18008339020'; // India Labourline toll-free

store.load();
const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'public')));

function minWageFor(state) {
  const s = minwage.states[state];
  return s ? { state, amount: s.unskilled, hi: s.hi, source: s.source } : null;
}
function stateForCity(city) {
  const c = parser.normalize(city || '');
  for (const [k, v] of Object.entries(minwage.cities)) if (c.includes(parser.normalize(k))) return v;
  return null;
}
function config() {
  return {
    claude: llm.enabled(), claudeModel: llm.enabled() ? llm.MODEL : null,
    sarvam: stt.enabled(), helpline: HELPLINE,
  };
}
function state() {
  const db = store.db;
  return {
    profile: db.profile,
    entries: [...db.entries].reverse(),
    balances: store.balances(),
    employers: store.employers(),
    minWage: minWageFor(db.profile.state),
    chain: store.verify(),
    config: config(),
  };
}

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.get('/api/state', (req, res) => res.json(state()));

app.post('/api/profile', (req, res) => {
  const { name, city } = req.body || {};
  const patch = { onboarded: true, demo: false };
  if (name) patch.name = String(name).slice(0, 40);
  if (city) { patch.city = String(city).slice(0, 40); patch.state = stateForCity(city); }
  const profile = store.setProfile(patch);
  res.json({ profile, minWage: minWageFor(profile.state) });
});

app.post('/api/parse', async (req, res) => {
  const text = String((req.body && req.body.text) || '').slice(0, 500);
  const known = store.employers();
  const field = req.body && req.body.field;
  if (field) return res.json(extractField(field, text, known));
  const rules = parser.parse(text, { knownEmployers: known });
  delete rules.tokens;
  let result = { ...rules, source: 'rules' };
  if (llm.enabled() && text.trim()) {
    const c = await llm.parseWithClaude(text, known);
    if (c) {
      const offset = c.date_offset_days ?? 0;
      const d = new Date(); d.setDate(d.getDate() + offset);
      let employer = c.employer, employerMatch = null;
      if (employer) {
        const m = parser.matchEmployer(employer, known);
        if (m) { employer = m.name; employerMatch = m; }
      }
      const date = parser.isoDate(d);
      const fields = c.intent === 'payment'
        ? { employer, amount: c.paid, date, dateOffset: offset }
        : {
          employer, site: c.site, date, dateOffset: offset,
          hours: c.hours ?? (c.half_day ? 4 : null), rate: c.agreed_rate, paid: c.paid, advance: c.advance,
          ...(c.half_day ? { dayFraction: 0.5 } : {}),
        };
      for (const k of Object.keys(fields)) if (fields[k] == null) delete fields[k];
      result = { intent: c.intent, fields, employerMatch, source: 'claude' };
    }
  }
  res.json(result);
});

/** Answer to a single follow-up question, or a correction after "nahi". */
function extractField(field, text, known) {
  const r = parser.parse(text, { knownEmployers: known });
  const n = parser.normalize(text);
  const has = (...w) => w.some((x) => n.includes(parser.normalize(x)));
  const nothing = has('kuch nahi', 'kuchh nahi', 'कुछ नहीं', 'nahi mila', 'नहीं मिला', 'zero', 'शून्य') || /^(nahi|नहीं|na|ना)$/.test(n);
  const num = parser.firstNumber(text);
  if (field === 'employer') {
    const m = r.fields.employer ? parser.matchEmployer(r.fields.employer, known) : null;
    const name = r.fields.employer || parser.extractName(text);
    const mm = m || (name ? parser.matchEmployer(name, known) : null);
    return { value: mm ? mm.name : name, employerMatch: mm };
  }
  if (field === 'hours') {
    if (num != null) return { value: num };
    if (has('aadha din', 'आधा दिन', 'half')) return { value: 4, dayFraction: 0.5 };
    if (has('poora din', 'pura din', 'पूरा दिन', 'full', 'dihadi', 'दिहाडी')) return { value: 8 };
    return { value: null };
  }
  if (field === 'paid' || field === 'advance') return { value: num != null ? num : nothing ? 0 : null };
  if (field === 'rate' || field === 'amount') return { value: num };
  if (field === 'correction') {
    const out = {};
    for (const k of ['employer', 'site', 'hours', 'rate', 'paid', 'advance', 'dayFraction']) if (r.fields[k] != null) out[k] = r.fields[k];
    if (r.fields.dateOffset) out.date = r.fields.date;
    const numericKeys = ['hours', 'rate', 'paid', 'advance'].filter((k) => out[k] != null);
    if (!numericKeys.length && num != null) {
      if (has('ghante', 'ghanta', 'घंटे', 'घंटा', 'hour')) out.hours = num;
      else if (has('advance', 'एडवांस', 'peshgi', 'पेशगी', 'udhaar', 'उधार')) out.advance = num;
      else if (has('mila', 'mile', 'मिला', 'मिले', 'diya', 'दिया', 'diye', 'दिए')) out.paid = num;
      else out.rate = num;
      delete out.employer; // a lone number correction never renames the employer
    }
    if (has('naam', 'नाम') && !out.employer) {
      const name = parser.extractName(text.replace(/naam|नाम/gi, ' '));
      if (name) { const m = parser.matchEmployer(name, known); out.employer = m ? m.name : name; }
    }
    return { fields: out };
  }
  return { value: null };
}

app.post('/api/stt', async (req, res) => {
  const { audioBase64, mime } = req.body || {};
  if (!stt.enabled()) return res.status(400).json({ ok: false, error: 'key not set' });
  if (!audioBase64) return res.status(400).json({ ok: false, error: 'no audio' });
  res.json(await stt.transcribe(audioBase64, mime));
});

app.post('/api/entries', (req, res) => {
  const b = req.body || {};
  const type = b.type === 'payment' ? 'payment' : 'work';
  const num = (v) => (v === null || v === undefined || v === '' || isNaN(Number(v)) ? null : Number(v));
  if (!b.employer) return res.status(400).json({ error: 'employer required' });
  if (type === 'work' && num(b.rate) == null) return res.status(400).json({ error: 'rate required' });
  if (type === 'payment' && num(b.amount) == null) return res.status(400).json({ error: 'amount required' });

  const known = store.employers();
  const m = parser.matchEmployer(b.employer, known);
  const employer = m ? m.name : String(b.employer).slice(0, 40);
  const tmpId = require('crypto').randomUUID();
  const audio = store.saveAudio(tmpId, b.audioBase64, b.audioMime);
  const entry = store.append({
    type, employer,
    site: b.site ? String(b.site).slice(0, 60) : null,
    date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : undefined,
    hours: num(b.hours), rate: num(b.rate), dayFraction: num(b.dayFraction) ?? (type === 'work' ? 1 : null),
    paid: num(b.paid) ?? 0, advance: num(b.advance) ?? 0, amount: num(b.amount),
    transcript: b.transcript ? String(b.transcript).slice(0, 500) : null,
    geo: b.geo && typeof b.geo.lat === 'number' ? { lat: +b.geo.lat.toFixed(5), lng: +b.geo.lng.toFixed(5) } : null,
    source: b.source === 'text' ? 'text' : 'voice',
    ...audio,
  });
  const mw = minWageFor(store.db.profile.state);
  const perDay = entry.rate != null && entry.hours && entry.hours > 8 ? Math.round((entry.rate * 8) / entry.hours) : entry.rate;
  const belowMin = type === 'work' && mw && entry.rate != null && (entry.dayFraction ?? 1) === 1 && perDay < mw.amount
    ? { minimum: mw.amount, rate: entry.rate, perEightHours: perDay, stateHi: mw.hi } : null;
  res.json({ entry, balance: store.balanceFor(employer), total: store.balances().total, belowMin, chain: store.verify() });
});

app.get('/api/summary', (req, res) => {
  const employer = req.query.employer;
  const known = store.employers();
  const m = employer ? parser.matchEmployer(employer, known) : null;
  res.json({
    employer: m ? m.name : null,
    balance: m ? store.balanceFor(m.name) : null,
    balances: store.balances(),
    weekly: store.weekly(),
  });
});

app.get('/api/case', (req, res) => {
  const known = store.employers();
  const m = parser.matchEmployer(req.query.employer || '', known);
  if (!m) return res.status(404).json({ error: 'employer not found', employers: known });
  const db = store.db;
  const entries = db.entries.filter((e) => store.sameEmployer(e.employer, m.name));
  const mw = minWageFor(db.profile.state);
  let gap = 0;
  if (mw) for (const e of entries) if (e.type === 'work' && e.rate != null && e.rate < mw.amount) gap += (mw.amount - e.rate) * (e.dayFraction ?? 1);
  res.json({
    profile: db.profile, employer: m.name, entries, balance: store.balanceFor(m.name),
    minWage: mw, minWageGap: gap, chain: store.verify(), helpline: HELPLINE, generatedAt: new Date().toISOString(),
    sites: [...new Set(entries.map((e) => e.site).filter(Boolean))],
  });
});

app.get('/api/verify', (req, res) => res.json(store.verify()));

app.get('/api/audio/:file', (req, res) => {
  const file = path.basename(req.params.file);
  const full = path.join(store.AUDIO_DIR, file);
  if (!fs.existsSync(full)) return res.status(404).end();
  res.sendFile(full);
});

app.post('/api/reset', (req, res) => { store.reset(); res.json(state()); });

app.listen(PORT, '0.0.0.0', () => {
  const c = config();
  console.log(`Hisaab Pakka running on http://localhost:${PORT}`);
  console.log(`  Speech-to-text: ${c.sarvam ? 'Sarvam (' + stt.MODEL + ')' : 'browser Web Speech API (SARVAM_API_KEY not set)'}`);
  console.log(`  Parser:         ${c.claude ? 'Claude (' + llm.MODEL + ') + rule-based fallback' : 'rule-based (ANTHROPIC_API_KEY not set)'}`);
});
