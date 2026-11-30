'use strict';
/**
 * Optional: Sarvam AI speech-to-text when SARVAM_API_KEY is set.
 * Without the key the browser's built-in speech recognition is used.
 */
const ENDPOINT = 'https://api.sarvam.ai/speech-to-text';
const MODEL = process.env.SARVAM_STT_MODEL || 'saarika:v2.5';

function enabled() { return Boolean(process.env.SARVAM_API_KEY); }

async function transcribe(base64, mime) {
  if (!enabled()) return { ok: false, error: 'key not set' };
  try {
    const buf = Buffer.from(base64, 'base64');
    const form = new FormData();
    const type = (mime || 'audio/webm').split(';')[0];
    form.append('file', new Blob([buf], { type }), `audio.${type.split('/')[1] || 'webm'}`);
    form.append('model', MODEL);
    form.append('language_code', 'hi-IN');
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'api-subscription-key': process.env.SARVAM_API_KEY }, body: form, signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return { ok: false, error: `Sarvam HTTP ${res.status}` };
    const data = await res.json();
    return data.transcript ? { ok: true, text: data.transcript } : { ok: false, error: 'empty transcript' };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

module.exports = { enabled, transcribe, MODEL };
