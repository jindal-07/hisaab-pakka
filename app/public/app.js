/* Hisaab Pakka: voice-first wage diary (client).
 * Listening: browser Web Speech API (hi-IN). Optional server-side Sarvam STT.
 * Speaking: browser speechSynthesis (hi-IN).
 * Conversation is a small state machine: idle -> (ask missing fields) -> confirm -> save.
 */
'use strict';

const $ = (s) => document.querySelector(s);
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const LOW_CONFIDENCE = 0.6;
const SILENCE_MS = 1500;

let S = null; // server state
const conv = { mode: 'idle', pending: null, queue: [], fails: 0, fieldFails: 0, caseEmployer: null };
let speaking = false, listening = false, autoListen = true, lastSource = 'voice';

// ---------------- helpers ----------------
const rupees = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
const spokenRs = (n) => `${Math.round(n || 0)} रुपये`;
const ji = (name) => (name ? `${name} जी` : 'ठेकेदार');
function fmtDate(iso) {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('hi-IN', { weekday: 'short', day: 'numeric', month: 'short' });
}
function dayWord(offset) { return offset === -1 ? 'कल, ' : offset === -2 ? 'परसों, ' : offset < -2 ? `${-offset} दिन पहले, ` : ''; }
async function api(url, body) {
  const res = await fetch(url, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { data, status: res.status });
  return data;
}
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ---------------- conversation bubbles ----------------
function bubble(who, text, src) {
  const el = document.createElement('div');
  el.className = `bubble ${who}`;
  el.innerHTML = esc(text) + (src ? `<span class="src">${esc(src)}</span>` : '');
  const box = $('#convo');
  box.appendChild(el);
  while (box.children.length > 8) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
}

// ---------------- speaking (TTS) ----------------
let hiVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  hiVoice = vs.find((v) => v.lang === 'hi-IN' && /google/i.test(v.name)) || vs.find((v) => v.lang === 'hi-IN') || vs.find((v) => (v.lang || '').startsWith('hi')) || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }

function say(text, { listenAfter = false } = {}) {
  bubble('app', text);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return; done = true; speaking = false; setMic();
      resolve();
      // keep the conversation hands-free, but only if the person is using their voice
      if (listenAfter && autoListen && SR && lastSource === 'voice') setTimeout(() => startListening(), 250);
    };
    if (!('speechSynthesis' in window)) return finish();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'hi-IN'; if (hiVoice) u.voice = hiVoice; u.rate = 0.95;
    u.onend = finish; u.onerror = finish;
    speaking = true; setMic();
    speechSynthesis.speak(u);
    setTimeout(finish, 2500 + text.length * 110); // Chrome sometimes never fires onend
  });
}
function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
      const t = ctx.currentTime + i * 0.12; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.2, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.start(t); o.stop(t + 0.3);
    });
  } catch (_) { /* no audio */ }
}

// ---------------- listening (STT + recorder + level meter) ----------------
const media = { stream: null, recorder: null, chunks: [], ctx: null, raf: 0, peak: 0, mime: '' };
let rec = null;

async function startRecorder() {
  media.chunks = []; media.peak = 0;
  try {
    media.stream = media.stream || await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) { media.stream = null; return; }
  try {
    media.mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((m) => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
    media.recorder = new MediaRecorder(media.stream, media.mime ? { mimeType: media.mime } : undefined);
    media.recorder.ondataavailable = (e) => e.data.size && media.chunks.push(e.data);
    media.recorder.start();
  } catch (_) { media.recorder = null; }
  try {
    media.ctx = media.ctx || new (window.AudioContext || window.webkitAudioContext)();
    const src = media.ctx.createMediaStreamSource(media.stream);
    const an = media.ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
    const buf = new Uint8Array(an.fftSize);
    $('#meter').classList.add('on');
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let sum = 0; for (const v of buf) { const x = (v - 128) / 128; sum += x * x; }
      const rms = Math.sqrt(sum / buf.length);
      media.peak = Math.max(media.peak, rms);
      $('#meterFill').style.width = Math.min(100, rms * 400) + '%';
      media.raf = requestAnimationFrame(tick);
    };
    tick();
  } catch (_) { /* meter optional */ }
}
function stopRecorder() {
  cancelAnimationFrame(media.raf);
  $('#meter').classList.remove('on'); $('#meterFill').style.width = '0';
  return new Promise((resolve) => {
    const r = media.recorder;
    if (!r || r.state === 'inactive') return resolve(null);
    r.onstop = () => {
      const blob = new Blob(media.chunks, { type: media.mime || 'audio/webm' });
      if (!blob.size) return resolve(null);
      const fr = new FileReader();
      fr.onload = () => resolve({ base64: String(fr.result).split(',')[1], mime: blob.type, size: blob.size });
      fr.readAsDataURL(blob);
    };
    r.stop();
  });
}

function setMic() {
  const m = $('#mic');
  m.classList.toggle('listening', listening);
  m.classList.toggle('speaking', speaking && !listening);
  $('#micLabel').textContent = listening ? 'सुन रहा हूँ…' : speaking ? 'बोल रहा हूँ…' : 'बोलो';
}

async function startListening() {
  if (listening) { if (rec) rec.stop(); return; }
  if (speaking && 'speechSynthesis' in window) { speechSynthesis.cancel(); speaking = false; } // barge-in
  if (!SR) {
    $('#noSpeech').hidden = false; $('#typebox').open = true; $('#typeInput').focus();
    return say('इस ब्राउज़र में आवाज़ पहचान नहीं है। Chrome इस्तेमाल करें, या नीचे लिखकर बताइए।');
  }
  listening = true; setMic();
  $('#live').textContent = '…';
  await startRecorder();
  let finalText = '', interim = '', conf = 0, err = null, gotAny = false, silence = null;
  rec = new SR();
  rec.lang = 'hi-IN'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1;
  const arm = () => { clearTimeout(silence); silence = setTimeout(() => rec && rec.stop(), SILENCE_MS); };
  const noSpeech = setTimeout(() => { if (!gotAny && rec) rec.stop(); }, 8000);
  rec.onresult = (ev) => {
    interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) { finalText += r[0].transcript + ' '; if (r[0].confidence) conf = r[0].confidence; }
      else interim += r[0].transcript;
    }
    gotAny = true;
    $('#live').textContent = (finalText + interim).trim();
    arm();
  };
  rec.onerror = (ev) => { err = ev.error; };
  rec.onend = async () => {
    clearTimeout(silence); clearTimeout(noSpeech);
    listening = false; rec = null; setMic();
    const audio = await stopRecorder();
    $('#live').textContent = '';
    onHeard((finalText + interim).trim(), conf, audio, err);
  };
  try { rec.start(); } catch (e) { listening = false; setMic(); }
}

async function onHeard(text, conf, audio, err) {
  if (err === 'not-allowed' || err === 'service-not-allowed') {
    autoListen = false; $('#typebox').open = true;
    return say('माइक की इजाज़त नहीं मिली। ब्राउज़र में माइक चालू करें, या नीचे लिखकर बताइए।');
  }
  // optional: higher-accuracy Indic STT on the server
  if (S && S.config.sarvam && audio) {
    try { const r = await api('/api/stt', { audioBase64: audio.base64, mime: audio.mime }); if (r.ok && r.text) { text = r.text; conf = 0; } } catch (_) { /* keep browser text */ }
  }
  if (!text) {
    conv.fails++;
    if (media.peak > 0 && media.peak < 0.02) return say('आवाज़ बहुत धीमी आई। फ़ोन मुँह के पास रख कर फिर बोलिए।', { listenAfter: conv.mode !== 'idle' });
    if (conv.fails >= 2 && conv.mode === 'idle') return startGuided('', null);
    return say('आवाज़ साफ़ नहीं आई। फ़ोन मुँह के पास रख कर फिर से बोलिए।', { listenAfter: conv.mode !== 'idle' });
  }
  if (conf && conf < LOW_CONFIDENCE) {
    bubble('user', text, `🎤 साफ़ नहीं (${Math.round(conf * 100)}%)`);
    conv.fails++;
    if (conv.fails >= 2 && conv.mode === 'idle') return startGuided(text, audio);
    return say('आवाज़ साफ़ नहीं आई। शोर से थोड़ा हट कर, फ़ोन मुँह के पास रख कर फिर बोलिए।', { listenAfter: true });
  }
  handleUtterance(text, { audio, source: 'voice', conf });
}

// ---------------- conversation state machine ----------------
async function handleUtterance(text, ctx = {}) {
  lastSource = ctx.source === 'text' ? 'text' : 'voice';
  bubble('user', text, ctx.source === 'text' ? '⌨️ लिखा' : '🎤 बोला');
  try {
    switch (conv.mode) {
      case 'confirm': return await onConfirm(text, ctx);
      case 'correct': return await onCorrect(text);
      case 'ask': return await onAsk(text, ctx);
      case 'onboard_name': return await onOnboardName(text);
      case 'onboard_city': return await onOnboardCity(text);
      case 'case_share': return await onCaseShare(text);
      case 'case_call': return await onCaseCall(text);
      default: return await onIdle(text, ctx);
    }
  } catch (e) {
    console.error(e);
    say('कुछ गड़बड़ हो गई। फिर से कोशिश कीजिए।');
    conv.mode = 'idle';
  }
}

async function onIdle(text, ctx) {
  const r = await api('/api/parse', { text });
  const f = r.fields || {};
  switch (r.intent) {
    case 'log': {
      conv.fails = 0;
      conv.pending = { type: 'work', ...f, transcript: text, audio: ctx.audio, source: ctx.source, employerMatch: r.employerMatch, parsedBy: r.source };
      if (conv.pending.hours == null) { conv.pending.hours = 8; conv.pending.assumedHours = true; }
      conv.queue = [];
      if (!conv.pending.employer) conv.queue.push('employer');
      if (conv.pending.rate == null) conv.queue.push('rate');
      return askNext();
    }
    case 'payment': {
      conv.fails = 0;
      conv.pending = { type: 'payment', ...f, transcript: text, audio: ctx.audio, source: ctx.source, employerMatch: r.employerMatch };
      conv.queue = [];
      if (!conv.pending.employer) conv.queue.push('employer');
      if (conv.pending.amount == null) conv.queue.push('amount');
      return askNext();
    }
    case 'balance': conv.fails = 0; return speakBalance(f.employer);
    case 'weekly': conv.fails = 0; return speakWeekly();
    case 'days': conv.fails = 0; return speakDays(f.employer);
    case 'case': conv.fails = 0; return startCase(f.employer);
    case 'help': return speakHelp();
    case 'confirm_yes': case 'confirm_no':
      return say('आज का काम बताइए, या पूछिए "कितना बाकी है?"');
    default:
      conv.fails++;
      if (conv.fails >= 2) return startGuided(text, ctx.audio);
      return say('समझ नहीं आया। आज का काम बताइए, जैसे "शर्मा जी के यहाँ 8 घंटे काम किया, 700 तय हुआ", या पूछिए "कितना बाकी है?"');
  }
}

function startGuided(text, audio) {
  conv.fails = 0;
  conv.pending = { type: 'work', transcript: text || null, audio, source: 'voice', guided: true };
  conv.queue = ['employer', 'hours', 'rate', 'paid'];
  bubble('app', 'चलिए, एक-एक करके पूछता हूँ।');
  return askNext();
}

const QUESTIONS = {
  employer: 'किसके यहाँ काम किया? ठेकेदार का नाम बताइए।',
  rate: 'कितने रुपये रोज़ तय हुए थे?',
  hours: 'कितने घंटे काम किया?',
  paid: 'आज कितने रुपये मिले? कुछ नहीं मिला तो "कुछ नहीं" बोलिए।',
  amount: 'कितने रुपये दिए?',
  case_employer: 'किसका केस बनाना है? ठेकेदार का नाम बताइए।',
};

function askNext() {
  if (!conv.queue.length) return readback();
  conv.mode = 'ask'; conv.fieldFails = 0;
  renderPending();
  return say(QUESTIONS[conv.queue[0]], { listenAfter: true });
}

async function onAsk(text, ctx) {
  const field = conv.queue[0];
  const r = await api('/api/parse', { text, field: field === 'case_employer' ? 'employer' : field });
  if (r.value == null || r.value === '') {
    conv.fieldFails++;
    if (conv.fieldFails >= 3) { conv.mode = 'idle'; conv.pending = null; renderPending(); return say('ठीक है, बाद में फिर से कोशिश करते हैं।'); }
    const hint = field === 'employer' || field === 'case_employer' ? 'सिर्फ़ नाम बोलिए, जैसे "शर्मा जी"।' : 'सिर्फ़ रकम बोलिए, जैसे "सात सौ"।';
    return say('समझ नहीं आया। ' + hint, { listenAfter: true });
  }
  if (field === 'case_employer') { conv.mode = 'idle'; return startCase(r.value); }
  conv.pending[field] = r.value;
  if (field === 'employer') conv.pending.employerMatch = r.employerMatch;
  if (field === 'hours') { conv.pending.assumedHours = false; if (r.dayFraction) conv.pending.dayFraction = r.dayFraction; }
  if (!conv.pending.audio && ctx.audio) conv.pending.audio = ctx.audio;
  conv.pending.transcript = [conv.pending.transcript, text].filter(Boolean).join(' | ');
  conv.queue.shift();
  return askNext();
}

function readbackText(p) {
  if (p.type === 'payment') return `${dayWord(p.dateOffset)}${ji(p.employer)} ने ${spokenRs(p.amount)} दिए। सही है?`;
  const parts = [`${dayWord(p.dateOffset)}${ji(p.employer)}`];
  if (p.site) parts.push(p.site);
  if (p.dayFraction === 0.5) parts.push('आधा दिन');
  else parts.push(`${p.hours} घंटे`);
  parts.push(`${p.rate} रुपये तय`);
  if (p.paid) parts.push(`${p.paid} रुपये मिले`);
  if (p.advance) parts.push(`${p.advance} रुपये एडवांस`);
  let s = parts.join(', ') + '।';
  if (p.employerMatch && !p.employerMatch.exact) s += ` ${ji(p.employerMatch.name)} वाले ही हैं ना?`;
  return s + ' सही है?';
}

function readback() {
  conv.mode = 'confirm';
  renderPending();
  return say(readbackText(conv.pending), { listenAfter: true });
}

async function onConfirm(text, ctx) {
  const r = await api('/api/parse', { text });
  if (r.intent === 'confirm_yes') return commit();
  if (r.intent === 'confirm_no') {
    conv.mode = 'correct';
    return say('क्या गलत है — नाम, पैसा या घंटे? सही बात बोलिए, जैसे "पैसा साढ़े सात सौ था"।', { listenAfter: true });
  }
  return onCorrect(text); // user spoke the correction directly
}

async function onCorrect(text) {
  const r = await api('/api/parse', { text, field: 'correction' });
  const f = r.fields || {};
  if (!Object.keys(f).length) {
    return say('समझ नहीं आया। जैसे बोलिए: "पैसा सात सौ था", "घंटे दस थे" या "नाम गुप्ता है"।', { listenAfter: true });
  }
  if (conv.pending.type === 'payment') {
    if (f.employer) conv.pending.employer = f.employer;
    const amt = f.paid ?? f.rate; if (amt != null) conv.pending.amount = amt;
  } else {
    Object.assign(conv.pending, f);
    if (f.hours != null) conv.pending.assumedHours = false;
    if (f.employer) conv.pending.employerMatch = null;
  }
  conv.pending.transcript = [conv.pending.transcript, `सुधार: ${text}`].join(' | ');
  return readback();
}

function getGeo() {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    const t = setTimeout(() => resolve(null), 4000);
    navigator.geolocation.getCurrentPosition(
      (p) => { clearTimeout(t); resolve({ lat: p.coords.latitude, lng: p.coords.longitude }); },
      () => { clearTimeout(t); resolve(null); },
      { maximumAge: 600000, timeout: 3500 },
    );
  });
}

async function commit() {
  const p = conv.pending;
  conv.mode = 'saving';
  const geo = await getGeo();
  const body = {
    type: p.type, employer: p.employer, site: p.site, date: p.date, hours: p.hours, rate: p.rate, dayFraction: p.dayFraction,
    paid: p.paid, advance: p.advance, amount: p.amount, transcript: p.transcript, source: p.source, geo,
    audioBase64: p.audio && p.audio.base64, audioMime: p.audio && p.audio.mime,
  };
  const res = await api('/api/entries', body);
  conv.pending = null; conv.mode = 'idle'; conv.fails = 0;
  renderPending();
  await refresh(res.entry.id);
  chime();
  const due = res.balance.due;
  let msg = due > 0 ? `लिख लिया। ${ji(res.balance.employer)} पर अब ${spokenRs(due)} बाकी हैं।` : `लिख लिया। ${ji(res.balance.employer)} का हिसाब साफ़ है।`;
  if (res.belowMin) {
    msg += ` ध्यान दीजिए: ${res.belowMin.stateHi} में कम से कम ${res.belowMin.minimum} रुपये रोज़ मिलने चाहिए, आपको ${res.belowMin.perEightHours} मिल रहे हैं।`;
  }
  return say(msg);
}

// ---------------- questions ----------------
async function speakBalance(employer) {
  const r = await api('/api/summary' + (employer ? `?employer=${encodeURIComponent(employer)}` : ''));
  if (employer && r.balance) {
    const b = r.balance;
    return say(b.due > 0 ? `${ji(b.employer)} पर ${spokenRs(b.due)} बाकी हैं, ${b.days} दिन के काम का।` : `${ji(b.employer)} का पूरा हिसाब साफ़ है।`);
  }
  if (employer && !r.balance) return say(`${ji(employer)} के नाम से कोई हिसाब नहीं मिला।`);
  const list = r.balances.list.filter((b) => b.due > 0);
  if (!list.length) return say('किसी पर कुछ बाकी नहीं है। हिसाब साफ़ है।');
  return say(`कुल ${spokenRs(r.balances.total.due)} बाकी हैं। ` + list.map((b) => `${ji(b.employer)} पर ${spokenRs(b.due)}`).join(', ') + '।');
}
async function speakWeekly() {
  const r = await api('/api/summary');
  const w = r.weekly;
  return say(`पिछले सात दिन में आपने ${w.days} दिन काम किया, ${spokenRs(w.earned)} कमाए, और ${spokenRs(w.received)} मिले।`);
}
async function speakDays(employer) {
  if (!employer) { const r = await api('/api/summary'); const d = r.balances.list.reduce((a, b) => a + b.days, 0); return say(`आपने कुल ${d} दिन काम किया है।`); }
  const r = await api(`/api/summary?employer=${encodeURIComponent(employer)}`);
  if (!r.balance) return say(`${ji(employer)} के नाम से कोई हिसाब नहीं मिला।`);
  return say(`${ji(r.balance.employer)} के यहाँ आपने ${r.balance.days} दिन काम किया।`);
}
function speakHelp() {
  return say('आप ऐसे बोल सकते हैं: "आज शर्मा जी के यहाँ 8 घंटे काम किया, 700 तय हुआ"। या पूछिए: "कितना बाकी है?", "इस हफ्ते कितना कमाया?", या "शर्मा जी का केस बनाओ"।');
}

// ---------------- case / claim sheet ----------------
async function startCase(employer) {
  if (!employer) {
    const owing = S.balances.list.filter((b) => b.due > 0);
    if (owing.length === 1) employer = owing[0].employer;
    else { conv.queue = ['case_employer']; conv.mode = 'ask'; conv.fieldFails = 0; return say(QUESTIONS.case_employer, { listenAfter: true }); }
  }
  let c;
  try { c = await api(`/api/case?employer=${encodeURIComponent(employer)}`); }
  catch (e) { return say(`${ji(employer)} के नाम से कोई हिसाब नहीं मिला।`); }
  conv.caseEmployer = c.employer;
  const b = c.balance;
  const url = `/case.html?employer=${encodeURIComponent(c.employer)}`;
  const absUrl = location.origin + url;
  const lines = [
    `मज़दूरी बकाया — ${S.profile.name || 'मज़दूर'} बनाम ${c.employer} (${c.sites.join(', ') || '—'})`,
    `${b.days} दिन काम, कुल ${rupees(b.earned)} बनता है, मिला ${rupees(b.received)}, बाकी ${rupees(b.due)}.`,
    c.minWageGap > 0 ? `न्यूनतम मज़दूरी (${rupees(c.minWage.amount)}/दिन) से ${rupees(c.minWageGap)} कम दिया गया.` : '',
    `हर दिन का रिकॉर्ड आवाज़ और समय के साथ (hash-chain से सुरक्षित): ${absUrl}`,
  ].filter(Boolean);
  $('#caseTitle').textContent = `${c.employer} — केस शीट तैयार`;
  $('#caseSummary').innerHTML = `<div>${b.days} दिन · बनता ${rupees(b.earned)} · मिला ${rupees(b.received)} · <b style="color:var(--due)">बाकी ${rupees(b.due)}</b></div>` +
    (c.minWageGap > 0 ? `<div class="below" style="margin-top:6px">न्यूनतम मज़दूरी से ${rupees(c.minWageGap)} कम</div>` : '');
  $('#caseOpen').href = url;
  $('#caseWa').href = 'https://wa.me/?text=' + encodeURIComponent(lines.join('\n'));
  $('#caseCall').href = `tel:${c.helpline}`;
  $('#caseCard').hidden = false;
  $('#caseCard').scrollIntoView({ behavior: 'smooth', block: 'center' });
  conv.mode = 'case_share';
  let msg = `${ji(c.employer)} का केस तैयार है: ${b.days} दिन का काम, ${spokenRs(b.due)} बाकी।`;
  if (c.minWageGap > 0) msg += ` न्यूनतम मज़दूरी के हिसाब से ${spokenRs(c.minWageGap)} और कम मिले।`;
  return say(msg + ' क्या WhatsApp पर भेजें?', { listenAfter: true });
}
async function yesNo(text) { const r = await api('/api/parse', { text }); return r.intent === 'confirm_yes' ? true : r.intent === 'confirm_no' ? false : null; }
async function onCaseShare(text) {
  const yn = await yesNo(text);
  if (yn) {
    const w = window.open($('#caseWa').href, '_blank');
    if (!w) $('#caseWa').classList.add('flash');
  }
  conv.mode = 'case_call';
  return say((yn ? 'हरे बटन से WhatsApp खुल जाएगा। ' : '') + 'क्या मज़दूर हेल्पलाइन पर कॉल करें?', { listenAfter: true });
}
async function onCaseCall(text) {
  const yn = await yesNo(text);
  conv.mode = 'idle';
  if (yn) { $('#caseCall').classList.add('flash'); location.href = $('#caseCall').href; return say('इंडिया लेबरलाइन को कॉल कर रहे हैं: 1800 833 9020।'); }
  return say('ठीक है। केस शीट नीचे बटन से खोल या प्रिंट कर सकते हैं।');
}

// ---------------- onboarding by voice ----------------
function startOnboarding() {
  conv.mode = 'onboard_name';
  return say('नमस्ते! मैं आपका हिसाब रखूँगा। अपना नाम बोलिए।', { listenAfter: true });
}
async function onOnboardName(text) {
  const r = await api('/api/parse', { text, field: 'employer' }); // same "pick the name" logic
  const name = r.value;
  if (!name) return say('नाम समझ नहीं आया। सिर्फ़ अपना नाम बोलिए।', { listenAfter: true });
  conv.onboardName = name;
  conv.mode = 'onboard_city';
  return say(`${name} जी, आप किस शहर में काम करते हैं?`, { listenAfter: true });
}
async function onOnboardCity(text) {
  const city = text.trim();
  const r = await api('/api/profile', { name: conv.onboardName, city });
  conv.mode = 'idle';
  await refresh();
  let msg = `ठीक है ${r.profile.name} जी। अब रोज़ शाम को बस बटन दबाकर बताइए आज किसके यहाँ काम किया, कितने घंटे, कितना तय हुआ और कितना मिला।`;
  if (r.minWage) msg += ` ${r.minWage.hi} में कम से कम ${r.minWage.amount} रुपये रोज़ की मज़दूरी है।`;
  return say(msg);
}

// ---------------- rendering ----------------
function renderPending() {
  const p = conv.pending;
  const box = $('#pending');
  if (!p || conv.mode === 'idle') { box.hidden = true; return; }
  const F = [];
  const add = (k, v, cls = '') => F.push(`<div class="field ${cls}"><div class="k">${k}</div><div class="v">${esc(v)}</div></div>`);
  if (p.type === 'payment') {
    add('👤 किसने दिया', p.employer ? ji(p.employer) : '?');
    add('💰 रकम', p.amount != null ? rupees(p.amount) : '?');
    add('📅 तारीख', p.date ? fmtDate(p.date) : 'आज');
  } else {
    add('👤 ठेकेदार', p.employer ? ji(p.employer) : '?');
    add('📍 साइट', p.site || '—');
    add('⏱ घंटे', p.dayFraction === 0.5 ? 'आधा दिन' : (p.hours ?? '?'), p.assumedHours ? 'assumed' : '');
    add('🤝 तय (रोज़)', p.rate != null ? rupees(p.rate) : '?');
    add('💵 मिला', rupees(p.paid || 0));
    add('↪ एडवांस', rupees(p.advance || 0));
    add('📅 तारीख', p.date ? fmtDate(p.date) : 'आज');
    if (p.parsedBy === 'claude') add('🧠 समझा', 'Claude');
  }
  $('#pendingFields').innerHTML = F.join('');
  box.hidden = false;
  $('#btnYes').disabled = conv.mode !== 'confirm';
}

function render(newId) {
  const p = S.profile;
  $('#who').textContent = `👷 ${p.name || '—'}${p.city ? ' · ' + p.city : ''}`;
  const c = S.config;
  $('#badges').innerHTML = [
    SR ? `<span class="badge on">🎤 आवाज़: ${c.sarvam ? 'Sarvam STT' : 'ब्राउज़र (hi-IN)'}</span>` : '<span class="badge off">🎤 इस ब्राउज़र में आवाज़ पहचान नहीं</span>',
    c.sarvam ? '' : '<span class="badge off" title="Set SARVAM_API_KEY for Indic speech-to-text">SARVAM_API_KEY: key not set — browser speech in use</span>',
    c.claude ? `<span class="badge on">🧠 Claude parser (${esc(c.claudeModel)})</span>` : '<span class="badge off" title="Set ANTHROPIC_API_KEY for AI parsing">ANTHROPIC_API_KEY: key not set — rule-based parser in use</span>',
  ].join('');

  const t = S.balances.total;
  $('#totalDue').textContent = rupees(t.due);
  $('#totalSub').textContent = `बनता ${rupees(t.earned)} · मिला ${rupees(t.received)}` + (S.minWage ? ` · न्यूनतम मज़दूरी (${S.minWage.hi}): ${rupees(S.minWage.amount)}/दिन` : '');

  $('#employers').innerHTML = S.balances.list.map((b) => {
    const rates = S.entries.filter((e) => e.type === 'work' && e.employer === b.employer).map((e) => e.rate);
    const low = S.minWage && rates.some((r) => r < S.minWage.amount);
    return `<div class="emp">
      <div class="name">${esc(ji(b.employer))}</div>
      <div class="due ${b.due > 0 ? '' : 'clear'}">${b.due > 0 ? rupees(b.due) : 'साफ़ ✔'}</div>
      <div class="meta">${b.days} दिन · बनता ${rupees(b.earned)} · मिला ${rupees(b.received)}</div>
      ${low ? `<div class="below">⚠ न्यूनतम मज़दूरी (${rupees(S.minWage.amount)}) से कम रेट</div>` : ''}
      ${b.due > 0 ? `<button class="btn" data-case="${esc(b.employer)}">📄 केस बनाओ</button>` : ''}
    </div>`;
  }).join('') || '<p class="hint">अभी कोई हिसाब नहीं। बटन दबाकर आज का काम बताइए।</p>';

  $('#entries').innerHTML = S.entries.map((e) => {
    const main = e.type === 'payment'
      ? `<span class="pay">💰 ${esc(ji(e.employer))} ने ${rupees(e.amount)} दिए</span>`
      : `${esc(ji(e.employer))}${e.site ? ' · ' + esc(e.site) : ''}`;
    const detail = e.type === 'payment' ? '' :
      `${e.dayFraction === 0.5 ? 'आधा दिन' : (e.hours ?? '?') + ' घंटे'} · तय ${rupees(e.rate)} · मिला ${rupees(e.paid)}${e.advance ? ' · एडवांस ' + rupees(e.advance) : ''}`;
    const time = new Date(e.createdAt).toLocaleTimeString('hi-IN', { hour: '2-digit', minute: '2-digit' });
    return `<li class="entry ${e.id === newId ? 'new' : ''}">
      <div class="l1"><span>${main}</span><span>${fmtDate(e.date)}</span></div>
      ${detail ? `<div class="l2">${detail}</div>` : ''}
      ${e.transcript ? `<div class="tx">“${esc(e.transcript)}”</div>` : ''}
      <div class="l3">
        ${e.audioFile ? `<audio controls preload="none" src="/api/audio/${esc(e.audioFile)}"></audio>` : ''}
        <span>🕒 ${time}</span>${e.geo ? '<span>📍 लोकेशन</span>' : ''}<span>🔗 <code>${e.hash.slice(0, 10)}</code></span>
        <span>${e.source === 'seed' ? 'डेमो' : e.source === 'text' ? '⌨️' : '🎤'}</span>
      </div></li>`;
  }).join('');

  const ch = S.chain;
  $('#chain').className = 'chain ' + (ch.ok ? 'ok' : 'bad');
  $('#chain').textContent = ch.ok ? `🔒 ${ch.count} एंट्री — रिकॉर्ड सुरक्षित (hash chain सही है)` : `⚠ रिकॉर्ड #${ch.brokenAt} में छेड़छाड़ मिली`;
}

async function refresh(newId) { S = await api('/api/state'); render(newId); }

// ---------------- wiring ----------------
const EXAMPLES = [
  'आज शर्मा जी की साइट पे काम किया सेक्टर 62, 8 घंटे, 500 तय हुआ, 200 एडवांस मिला',
  'kal Gupta ji ke yahan kaam kiya, saade saat sau tay hua, teen sau mila',
  'शर्मा जी पे कितना बाकी है?',
  'is hafte kitna kamaya',
  'Sharma ji ne aaj paanch sau diye',
  'शर्मा जी का केस बनाओ',
];

document.addEventListener('DOMContentLoaded', async () => {
  if (!SR) $('#noSpeech').hidden = false;
  $('#mic').addEventListener('click', () => startListening());
  $('#btnYes').addEventListener('click', () => conv.mode === 'confirm' && handleUtterance('हाँ', { source: 'text' }));
  $('#btnNo').addEventListener('click', () => conv.mode === 'confirm' && handleUtterance('नहीं', { source: 'text' }));
  $('#typeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('#typeInput').value.trim(); if (!v) return;
    $('#typeInput').value = '';
    handleUtterance(v, { source: 'text' });
  });
  $('#chips').innerHTML = EXAMPLES.map((x) => `<button class="chip" type="button">${esc(x)}</button>`).join('');
  $('#chips').addEventListener('click', (e) => { if (e.target.classList.contains('chip')) handleUtterance(e.target.textContent, { source: 'text' }); });
  $('#employers').addEventListener('click', (e) => { const b = e.target.closest('[data-case]'); if (b) startCase(b.dataset.case); });
  $('#btnReset').addEventListener('click', async () => { if (!confirm('डेमो डेटा फिर से शुरू करें?')) return; S = await api('/api/reset', {}); conv.mode = 'idle'; conv.pending = null; renderPending(); $('#caseCard').hidden = true; render(); });
  $('#btnNewUser').addEventListener('click', () => startOnboarding());
  try { await refresh(); } catch (e) { bubble('app', 'सर्वर से जुड़ नहीं पाए।'); }
  bubble('app', `नमस्ते ${S && S.profile.name ? S.profile.name + ' जी' : ''}! बटन दबाकर आज का काम बताइए।`);
});
