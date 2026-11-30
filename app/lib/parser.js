'use strict';
/**
 * Rule-based parser for spoken Hindi / Hinglish wage-diary sentences.
 * Works with no API keys. Handles Devanagari and Roman script, Hindi number
 * words ("saade saat sau" = 750), digits, and common synonyms.
 *
 * parse(text, { knownEmployers, today }) -> { intent, fields, employerMatch }
 */

// ---------- normalisation ----------
const DEV_DIGITS = { '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9' };

function normalize(text) {
  let t = String(text || '').toLowerCase();
  t = t.replace(/[०-९]/g, (d) => DEV_DIGITS[d]);
  t = t.normalize('NFC');
  // nukta forms -> plain (ज़ -> ज, ढ़ -> ढ, ड़ -> ड, फ़ -> फ)
  t = t.replace(/़/g, '');
  t = t.replace(/(\d),(?=\d)/g, '$1'); // 2,300 -> 2300
  t = t.replace(/₹/g, ' ');
  t = t.replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2');
  t = t.replace(/[,.!?।;:"'()\-–—/\\]+/g, ' ');
  return t.replace(/\s+/g, ' ').trim();
}

function tokenize(text) {
  const n = normalize(text);
  return n ? n.split(' ') : [];
}

const set = (...words) => new Set(words.map((w) => w.normalize('NFC').replace(/़/g, '')));

// ---------- numbers ----------
const UNITS = {
  ek: 1, एक: 1, do: 2, दो: 2, teen: 3, tin: 3, तीन: 3, char: 4, chaar: 4, चार: 4,
  paanch: 5, panch: 5, pach: 5, पांच: 5, पाँच: 5, chhe: 6, chhah: 6, che: 6, छह: 6, 'छः': 6, छे: 6, छै: 6,
  saat: 7, sat: 7, सात: 7, aath: 8, ath: 8, आठ: 8, nau: 9, नौ: 9, das: 10, दस: 10,
  gyarah: 11, ग्यारह: 11, barah: 12, baarah: 12, बारह: 12, terah: 13, तेरह: 13, chaudah: 14, चौदह: 14,
  pandrah: 15, पंद्रह: 15, पन्द्रह: 15, solah: 16, सोलह: 16, satrah: 17, सत्रह: 17, atharah: 18, अठारह: 18,
  unnis: 19, उन्नीस: 19, bees: 20, bis: 20, बीस: 20, pachchis: 25, pachis: 25, पच्चीस: 25, tees: 30, तीस: 30,
  chalis: 40, chaalis: 40, चालीस: 40, pachas: 50, pachaas: 50, पचास: 50, साठ: 60, sattar: 70, सत्तर: 70,
  assi: 80, अस्सी: 80, nabbe: 90, नब्बे: 90,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
};
const FRACTIONS = { dedh: 1.5, derh: 1.5, डेढ: 1.5, dhai: 2.5, dhaai: 2.5, ढाई: 2.5 };
const PREFIX_ADJ = { saade: 0.5, sade: 0.5, sadhe: 0.5, saadhe: 0.5, साढे: 0.5, sava: 0.25, sawa: 0.25, सवा: 0.25, paune: -0.25, पौने: -0.25 };
const MULT = { sau: 100, सौ: 100, hundred: 100, hazaar: 1000, hazar: 1000, hajar: 1000, हजार: 1000, thousand: 1000, lakh: 100000, लाख: 100000 };

function norm(w) { return w.normalize('NFC').replace(/़/g, ''); }
const UNIT_MAP = new Map(Object.entries(UNITS).map(([k, v]) => [norm(k), v]));
const FRAC_MAP = new Map(Object.entries(FRACTIONS).map(([k, v]) => [norm(k), v]));
const ADJ_MAP = new Map(Object.entries(PREFIX_ADJ).map(([k, v]) => [norm(k), v]));
const MULT_MAP = new Map(Object.entries(MULT).map(([k, v]) => [norm(k), v]));

function isNumberToken(tok, next) {
  if (/^\d+(\.\d+)?$/.test(tok)) return true;
  if (UNIT_MAP.has(tok) || FRAC_MAP.has(tok) || MULT_MAP.has(tok)) return true;
  // "saade" only counts when followed by a number word/digit
  if (ADJ_MAP.has(tok) && next && (UNIT_MAP.has(next) || /^\d/.test(next))) return true;
  return false;
}

/** Find number phrases in a token list. Returns [{value, start, end}] (end exclusive). */
function findNumbers(tokens) {
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    if (!isNumberToken(tokens[i], tokens[i + 1])) { i++; continue; }
    const start = i;
    let total = 0, current = 0, adj = 0, any = false, lastAtomic = false;
    while (i < tokens.length && isNumberToken(tokens[i], tokens[i + 1])) {
      const t = tokens[i];
      const atomic = /^\d/.test(t) || UNIT_MAP.has(t) || FRAC_MAP.has(t);
      // "Sector 62 aath ghante": two plain numbers in a row are separate values
      if (atomic && lastAtomic) break;
      lastAtomic = atomic;
      if (/^\d/.test(t)) { current += parseFloat(t); any = true; }
      else if (UNIT_MAP.has(t)) { current += UNIT_MAP.get(t); any = true; }
      else if (FRAC_MAP.has(t)) { current += FRAC_MAP.get(t); any = true; }
      else if (ADJ_MAP.has(t)) { adj = ADJ_MAP.get(t); }
      else if (MULT_MAP.has(t)) {
        const m = MULT_MAP.get(t);
        const base = (current || 1) + adj; adj = 0;
        if (m >= 1000) { total += base * m; current = 0; } else { current = base * m; }
        any = true;
      }
      i++;
    }
    if (any) out.push({ value: Math.round((total + current + adj) * 100) / 100, start, end: i });
  }
  return out;
}

// ---------- keyword classes ----------
const HOURS_W = set('ghante', 'ghanta', 'ghanton', 'ghante', 'hours', 'hour', 'hrs', 'hr', 'घंटे', 'घंटा', 'घण्टे', 'घंटों', 'घंटो');
const RATE_W = set('tay', 'tai', 'tey', 'tae', 'fix', 'fixed', 'rate', 'dihadi', 'dihaadi', 'diharhi', 'majdoori', 'mazdoori', 'mazduri', 'roz', 'rozana',
  'तय', 'फिक्स', 'रेट', 'दिहाडी', 'दिहाड़ी', 'मजदूरी', 'रोज', 'रोजाना', 'baat', 'बात');
const ADV_W = set('advance', 'adwance', 'edvance', 'peshgi', 'udhaar', 'udhar', 'एडवांस', 'अडवांस', 'एडवान्स', 'पेशगी', 'उधार');
const PAID_W = set('mila', 'mile', 'mili', 'milaa', 'diya', 'diye', 'diyе', 'di', 'de', 'payment', 'paid', 'pay', 'nagad', 'cash',
  'मिला', 'मिले', 'मिली', 'दिया', 'दिए', 'दिये', 'दी', 'पेमेंट', 'नकद', 'कैश');
const CURRENCY_W = set('rupaye', 'rupaya', 'rupay', 'rupees', 'rupee', 'rs', 'rupe', 'रुपये', 'रुपए', 'रुपया', 'रूपये', 'रु');
const EMP_MARKERS = set('thekedar', 'thekedaar', 'thekedaar', 'theka', 'seth', 'malik', 'maalik', 'contractor', 'ji', 'jee', 'sahab', 'saheb', 'sab', 'babu',
  'ठेकेदार', 'सेठ', 'मालिक', 'कॉन्ट्रैक्टर', 'कांट्रेक्टर', 'कॉन्ट्रेक्टर', 'जी', 'साहब', 'साब', 'बाबू');
const STOP = set('aaj', 'kal', 'parso', 'parson', 'ne', 'ki', 'ka', 'ke', 'pe', 'par', 'mein', 'me', 'se', 'ko', 'hai', 'tha', 'thi', 'the', 'aur', 'maine',
  'mera', 'meri', 'mere', 'haan', 'nahi', 'kaam', 'kiya', 'site', 'wale', 'wala', 'yahan', 'yaha', 'unke', 'unhone', 'kitna', 'baaki', 'hua', 'ho',
  'आज', 'कल', 'परसों', 'ने', 'की', 'का', 'के', 'पे', 'पर', 'में', 'से', 'को', 'है', 'था', 'थी', 'थे', 'और', 'मैंने', 'मेरा', 'मेरी', 'हाँ', 'हां',
  'नहीं', 'काम', 'किया', 'साइट', 'वाले', 'वाला', 'यहाँ', 'यहां', 'उनके', 'उन्होंने', 'कितना', 'बाकी', 'हुआ', 'हो', 'sector', 'सेक्टर', 'i', 'today');

const YES_W = set('haan', 'han', 'haa', 'ha', 'haanji', 'hanji', 'ji', 'sahi', 'theek', 'thik', 'thick', 'ok', 'okay', 'yes', 'yeah', 'bilkul', 'correct', 'right',
  'हाँ', 'हां', 'हा', 'जी', 'सही', 'ठीक', 'ओके', 'बिल्कुल', 'बिलकुल', 'यस');
const NO_W = set('nahi', 'nahin', 'nai', 'na', 'galat', 'no', 'nope', 'wrong', 'नहीं', 'नही', 'ना', 'गलत', 'नो');

const SITE_PREFIX = set('sector', 'सेक्टर', 'phase', 'फेज', 'block', 'ब्लॉक', 'plot', 'प्लॉट', 'gali', 'गली');

const WEEKDAYS = [
  [set('ravivar', 'itwaar', 'itvaar', 'sunday', 'रविवार', 'इतवार'), 0],
  [set('somvar', 'somwar', 'monday', 'सोमवार'), 1],
  [set('mangalvar', 'mangalwar', 'tuesday', 'मंगलवार'), 2],
  [set('budhvar', 'budhwar', 'wednesday', 'बुधवार'), 3],
  [set('guruvar', 'guruwar', 'brihaspativar', 'thursday', 'गुरुवार', 'बृहस्पतिवार'), 4],
  [set('shukravar', 'shukrawar', 'friday', 'शुक्रवार'), 5],
  [set('shanivar', 'shaniwar', 'saturday', 'शनिवार'), 6],
];

// ---------- helpers ----------
function hasAny(tokens, words) { return tokens.some((t) => words.has(t)); }
function textHas(normText, phrases) { return phrases.some((p) => normText.includes(norm(p))); }

function isoDate(d) {
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Rough Devanagari -> Roman transliteration, used only for matching names across scripts. */
const DEV_CONS = { क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n', च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n', ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n', प: 'p', फ: 'f', ब: 'b', भ: 'bh', म: 'm', य: 'y', र: 'r', ल: 'l', व: 'v', श: 'sh', ष: 'sh', स: 's', ह: 'h' };
const DEV_VOW = { अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऋ: 'ri' };
const DEV_MATRA = { 'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ृ': 'ri', 'ं': 'n', 'ँ': 'n', 'ः': 'h' };
function translit(word) {
  let out = '';
  const chars = [...norm(word)];
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (DEV_CONS[c]) {
      out += DEV_CONS[c];
      const nx = chars[i + 1];
      if (nx === '्') { i++; continue; }
      if (nx && DEV_MATRA[nx]) continue;
      out += 'a';
    } else if (DEV_MATRA[c]) out += DEV_MATRA[c];
    else if (DEV_VOW[c]) out += DEV_VOW[c];
    else if (c !== '्') out += c;
  }
  return out;
}
/** Script-independent "skeleton" key: Sharma / शर्मा -> "srm". */
function nameKey(name) {
  const r = translit(String(name || '').toLowerCase()).replace(/w/g, 'v').replace(/[^a-z]/g, '');
  if (!r) return '';
  const first = r[0];
  const rest = r.slice(1).replace(/[aeiouhy]/g, '');
  return (first.replace(/[aeiou]/, 'a') + rest).replace(/(.)\1+/g, '$1');
}
function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  }
  return dp[a.length][b.length];
}

function displayName(w) {
  if (/^[a-z]/.test(w)) return w[0].toUpperCase() + w.slice(1);
  return w;
}

/** Match a spoken name against known employers. Returns {name, exact} or null. */
function matchEmployer(candidate, knownEmployers = []) {
  const key = nameKey(candidate);
  if (!key) return null;
  for (const k of knownEmployers) if (nameKey(k) === key) return { name: k, exact: true };
  if (key.length >= 3) {
    for (const k of knownEmployers) {
      const kk = nameKey(k);
      if (kk.length >= 3 && levenshtein(kk, key) === 1) return { name: k, exact: false };
    }
  }
  return null;
}

function findKnownEmployerInTokens(tokens, knownEmployers) {
  for (const t of tokens) {
    if (STOP.has(t) || t.length < 2 || /^\d/.test(t)) continue;
    const m = matchEmployer(t, knownEmployers);
    if (m && m.exact) return m;
  }
  return null;
}

function extractEmployer(tokens) {
  // "<name> thekedar|ji|seth ..." or "<name> ke yahan"
  for (let i = 1; i < tokens.length; i++) {
    const prev = tokens[i - 1];
    const isMarker = EMP_MARKERS.has(tokens[i]);
    const isKeYahan = (tokens[i] === 'ke' || tokens[i] === 'के') && /^(yahan|yaha|yahaan|यहाँ|यहां|यहा)$/.test(tokens[i + 1] || '');
    if ((isMarker || isKeYahan) && prev && !STOP.has(prev) && !isNumberToken(prev) && !EMP_MARKERS.has(prev) && !YES_W.has(prev) && prev.length > 1) {
      return prev;
    }
  }
  return null;
}

function extractSite(tokens) {
  for (let i = 0; i < tokens.length - 1; i++) {
    if (SITE_PREFIX.has(tokens[i]) && /^\d+[a-z]?$/.test(tokens[i + 1])) {
      const label = { सेक्टर: 'Sector', फेज: 'Phase', ब्लॉक: 'Block', प्लॉट: 'Plot', गली: 'Gali' }[tokens[i]] || displayName(tokens[i]);
      return { site: `${label} ${tokens[i + 1]}`, used: [i, i + 1] };
    }
  }
  // "<place> site" / "<place> साइट" where place is not a stopword
  for (let i = 1; i < tokens.length; i++) {
    if ((tokens[i] === 'site' || tokens[i] === 'साइट') && !STOP.has(tokens[i - 1]) && !EMP_MARKERS.has(tokens[i - 1]) && !isNumberToken(tokens[i - 1])) {
      return { site: displayName(tokens[i - 1]), used: [i - 1] };
    }
  }
  return { site: null, used: [] };
}

function extractDate(tokens, today) {
  const d = new Date(today);
  if (hasAny(tokens, set('parso', 'parson', 'परसों', 'परसो'))) { d.setDate(d.getDate() - 2); return { date: isoDate(d), offset: -2 }; }
  if (hasAny(tokens, set('kal', 'कल', 'yesterday'))) { d.setDate(d.getDate() - 1); return { date: isoDate(d), offset: -1 }; }
  for (const [words, dow] of WEEKDAYS) {
    if (hasAny(tokens, words)) {
      const diff = (d.getDay() - dow + 7) % 7;
      d.setDate(d.getDate() - diff);
      return { date: isoDate(d), offset: -diff };
    }
  }
  return { date: isoDate(d), offset: 0 };
}

/** Classify each number phrase by the nearest keyword. */
function classifyNumbers(tokens, numbers, skipIdx) {
  const res = {};
  const unassigned = [];
  for (const n of numbers) {
    if (skipIdx.has(n.start)) continue;
    const after = tokens.slice(n.end, n.end + 4).filter((t) => !CURRENCY_W.has(t));
    const before = tokens.slice(Math.max(0, n.start - 2), n.start).filter((t) => !CURRENCY_W.has(t));
    let field = null;
    // first keyword after the number wins; stop at the next number
    for (const t of after.slice(0, 3)) {
      if (isNumberToken(t)) break;
      if (ADV_W.has(t)) { field = 'advance'; break; }
      if (HOURS_W.has(t)) { field = 'hours'; break; }
      if (RATE_W.has(t)) { field = 'rate'; break; }
      if (PAID_W.has(t)) { field = 'paid'; break; }
    }
    if (!field) {
      if (before.some((t) => ADV_W.has(t))) field = 'advance';
      else if (before.some((t) => RATE_W.has(t))) field = 'rate';
      else if (before.some((t) => HOURS_W.has(t))) field = 'hours';
      else if (before.some((t) => PAID_W.has(t))) field = 'paid';
    }
    if (field && res[field] == null) res[field] = n.value;
    else if (!field) unassigned.push(n.value);
  }
  return { res, unassigned };
}

/**
 * Main entry point.
 * intent: confirm_yes | confirm_no | log | payment | balance | weekly | days | case | help | unknown
 */
function parse(text, opts = {}) {
  const knownEmployers = opts.knownEmployers || [];
  const today = opts.today ? new Date(opts.today) : new Date();
  const tokens = tokenize(text);
  const normText = tokens.join(' ');
  const fields = {};
  let employerMatch = null;

  if (!tokens.length) return { intent: 'unknown', fields, employerMatch, tokens };

  // short yes / no answers
  if (tokens.length <= 4) {
    if (hasAny(tokens, NO_W)) return { intent: 'confirm_no', fields, employerMatch, tokens };
    const filler = set('hai', 'है', 'h', 'ji', 'जी', 'bhai', 'भाई');
    if (hasAny(tokens, YES_W) && tokens.every((t) => YES_W.has(t) || filler.has(t))) return { intent: 'confirm_yes', fields, employerMatch, tokens };
  }

  // employer
  const known = findKnownEmployerInTokens(tokens, knownEmployers);
  const spoken = extractEmployer(tokens);
  if (known) { fields.employer = known.name; employerMatch = known; }
  else if (spoken) {
    const m = matchEmployer(spoken, knownEmployers);
    if (m) { fields.employer = m.name; employerMatch = m; }
    else fields.employer = displayName(spoken);
  }

  // query intents
  const isCase = hasAny(tokens, set('case', 'kes', 'shikayat', 'complaint', 'केस', 'शिकायत', 'कंप्लेंट', 'कम्प्लेंट'));
  const isWeekly = hasAny(tokens, set('hafte', 'hafta', 'week', 'kamaya', 'kamai', 'हफ्ते', 'हफ्ता', 'कमाया', 'कमाई', 'सप्ताह'));
  const isDays = textHas(normText, ['kitne din', 'कितने दिन', 'how many days']);
  const isBalance = hasAny(tokens, set('baaki', 'baki', 'bakaya', 'bakki', 'balance', 'बाकी', 'बकाया', 'बाक़ी')) || textHas(normText, ['kitna lena', 'कितना लेना', 'kitna dena', 'कितना देना']);
  const isHelp = hasAny(tokens, set('madad', 'help', 'मदद', 'सहायता'));

  const numbers = findNumbers(tokens);
  const siteInfo = extractSite(tokens);
  if (siteInfo.site) fields.site = siteInfo.site;
  const skip = new Set();
  for (const n of numbers) if (siteInfo.used.includes(n.start)) skip.add(n.start);
  const { res, unassigned } = classifyNumbers(tokens, numbers, skip);

  if (isCase) return { intent: 'case', fields, employerMatch, tokens };
  if (isDays) return { intent: 'days', fields, employerMatch, tokens };
  if (isWeekly && !res.rate && !res.hours) return { intent: 'weekly', fields, employerMatch, tokens };
  if (isBalance && !res.rate && !res.hours) return { intent: 'balance', fields, employerMatch, tokens };
  if (isHelp && !numbers.length) return { intent: 'help', fields, employerMatch, tokens };

  const halfDay = textHas(normText, ['aadha din', 'adha din', 'aadhe din', 'आधा दिन', 'आधे दिन', 'half day']);
  const fullDay = textHas(normText, ['poora din', 'pura din', 'पूरा दिन', 'full day']) || hasAny(tokens, set('dihadi', 'दिहाडी'));
  if (res.hours != null) fields.hours = res.hours;
  else if (halfDay) fields.hours = 4;
  else if (fullDay) fields.hours = 8;
  if (halfDay) fields.dayFraction = 0.5;
  if (res.rate != null) fields.rate = res.rate;
  if (res.paid != null) fields.paid = res.paid;
  if (res.advance != null) fields.advance = res.advance;

  // a lone unlabelled amount: treat as the rate if we are logging work
  if (fields.rate == null && unassigned.length) {
    const big = unassigned.find((v) => v >= 50);
    if (big != null) fields.rate = big;
  }

  const workWords = hasAny(tokens, set('kaam', 'kam', 'kiya', 'work', 'worked', 'काम', 'किया', 'मजदूरी', 'dihadi', 'दिहाडी', 'site', 'साइट'));
  const { date, offset } = extractDate(tokens, today);

  // payment only: "Sharma ji ne aaj 500 diye"
  if (fields.paid != null && fields.rate == null && fields.hours == null && !workWords) {
    return { intent: 'payment', fields: { employer: fields.employer, amount: fields.paid, date, dateOffset: offset }, employerMatch, tokens };
  }

  if (fields.employer || fields.rate != null || fields.hours != null || workWords) {
    fields.date = date;
    fields.dateOffset = offset;
    return { intent: 'log', fields, employerMatch, tokens };
  }
  return { intent: 'unknown', fields, employerMatch, tokens };
}

/** Pull the first number from a short answer ("saat sau", "700 rupaye"). */
function firstNumber(text) {
  const n = findNumbers(tokenize(text));
  return n.length ? n[0].value : null;
}

/** Pull a name from a short answer ("Sharma ji", "शर्मा ठेकेदार", "mera naam Ramesh hai"). */
function extractName(text) {
  const tokens = tokenize(text).filter((t) => !STOP.has(t) && !EMP_MARKERS.has(t) && !isNumberToken(t) &&
    !set('naam', 'नाम', 'mera', 'मेरा', 'hai', 'है', 'main', 'मैं', 'hoon', 'हूँ', 'हूं').has(t));
  return tokens.length ? displayName(tokens[0]) : null;
}

module.exports = { parse, normalize, tokenize, findNumbers, firstNumber, extractName, nameKey, matchEmployer, translit, isoDate, YES_W, NO_W };
