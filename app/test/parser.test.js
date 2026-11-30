'use strict';
const assert = require('assert');
const { parse, findNumbers, tokenize, nameKey, firstNumber, extractName } = require('../lib/parser');

const TODAY = '2026-11-30T12:00:00';
const known = ['शर्मा', 'Verma'];
let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ok  ', name); }
  catch (e) { fail++; console.log('  FAIL', name, '\n       ', e.message); }
}
const p = (s) => parse(s, { knownEmployers: known, today: TODAY });

console.log('numbers');
t('saade saat sau = 750', () => assert.strictEqual(findNumbers(tokenize('saade saat sau'))[0].value, 750));
t('do hazaar teen sau = 2300', () => assert.strictEqual(findNumbers(tokenize('do hazaar teen sau'))[0].value, 2300));
t('dhai sau = 250', () => assert.strictEqual(findNumbers(tokenize('dhai sau'))[0].value, 250));
t('Devanagari साढ़े सात सौ = 750', () => assert.strictEqual(findNumbers(tokenize('साढ़े सात सौ'))[0].value, 750));
t('digits with comma ₹2,300', () => assert.strictEqual(findNumbers(tokenize('₹2,300'))[0].value, 2300));
t('firstNumber "700 रुपये"', () => assert.strictEqual(firstNumber('700 रुपये'), 700));

console.log('names');
t('Sharma ~ शर्मा', () => assert.strictEqual(nameKey('Sharma'), nameKey('शर्मा')));
t('Verma ~ वर्मा', () => assert.strictEqual(nameKey('Verma'), nameKey('वर्मा')));
t('extractName "mera naam Ramesh hai"', () => assert.strictEqual(extractName('mera naam Ramesh hai'), 'Ramesh'));

console.log('log entries');
t('Hinglish full sentence', () => {
  const r = p('Aaj Sharma thekedar ki site pe kaam kiya, Sector 62, aath ghante, saat sau tay hua, do sau advance mila');
  assert.strictEqual(r.intent, 'log');
  assert.strictEqual(r.fields.employer, 'शर्मा');
  assert.strictEqual(r.fields.site, 'Sector 62');
  assert.strictEqual(r.fields.hours, 8);
  assert.strictEqual(r.fields.rate, 700);
  assert.strictEqual(r.fields.advance, 200);
  assert.strictEqual(r.fields.date, '2026-11-30');
});
t('Devanagari with digits (Chrome hi-IN style)', () => {
  const r = p('आज शर्मा ठेकेदार की साइट पे काम किया सेक्टर 62 8 घंटे 700 तय हुआ 200 एडवांस मिला');
  assert.deepStrictEqual([r.intent, r.fields.employer, r.fields.site, r.fields.hours, r.fields.rate, r.fields.advance], ['log', 'शर्मा', 'Sector 62', 8, 700, 200]);
});
t('new employer + paid + yesterday', () => {
  const r = p('kal Gupta ji ke yahan kaam kiya 600 tay hua 300 mila');
  assert.deepStrictEqual([r.intent, r.fields.employer, r.fields.rate, r.fields.paid, r.fields.date], ['log', 'Gupta', 600, 300, '2026-11-29']);
});
t('dialect synonyms: seth, peshgi, dihadi', () => {
  const r = p('verma seth ke yahan dihadi ki, paanch sau rate, sau rupaye peshgi');
  assert.deepStrictEqual([r.intent, r.fields.employer, r.fields.rate, r.fields.advance, r.fields.hours], ['log', 'Verma', 500, 100, 8]);
});
t('half day', () => {
  const r = p('aaj aadha din kaam kiya Verma ji ke yahan 400 tay');
  assert.strictEqual(r.fields.dayFraction, 0.5);
  assert.strictEqual(r.fields.rate, 400);
});

console.log('other intents');
t('payment', () => { const r = p('Sharma ji ne aaj paanch sau diye'); assert.deepStrictEqual([r.intent, r.fields.employer, r.fields.amount], ['payment', 'शर्मा', 500]); });
t('balance total', () => assert.strictEqual(p('kitna baaki hai').intent, 'balance'));
t('balance employer (Devanagari)', () => { const r = p('शर्मा जी पे कितना बाकी है'); assert.deepStrictEqual([r.intent, r.fields.employer], ['balance', 'शर्मा']); });
t('weekly', () => assert.strictEqual(p('is hafte kitna kamaya').intent, 'weekly'));
t('days', () => assert.strictEqual(p('Sharma ji ke yahan kitne din kaam kiya').intent, 'days'));
t('case', () => { const r = p('Sharma ji ka case banao'); assert.deepStrictEqual([r.intent, r.fields.employer], ['case', 'शर्मा']); });
t('mera case banao', () => assert.strictEqual(p('mera case banao').intent, 'case'));
t('yes', () => assert.strictEqual(p('haan sahi hai').intent, 'confirm_yes'));
t('yes Devanagari', () => assert.strictEqual(p('हाँ जी').intent, 'confirm_yes'));
t('no', () => assert.strictEqual(p('nahi').intent, 'confirm_no'));
t('unknown chatter', () => assert.strictEqual(p('mausam accha hai').intent, 'unknown'));
t('correction "paisa saade saat sau tha"', () => assert.strictEqual(firstNumber('paisa saade saat sau tha'), 750));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
