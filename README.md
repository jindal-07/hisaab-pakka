# हिसाब पक्का · Hisaab Pakka

**A voice-first wage diary for India's daily-wage workers.** Speak for 10 seconds at the end of the day, and keep proof of every day's work and wages.

> *"Aaj Sharma thekedar ki site pe kaam kiya, Sector 62, aath ghante, saat sau tay hua, do sau advance mila."*
> → The app reads it back in Hindi, saves it on "haan" as a timestamped, voice-recorded, tamper-evident entry, and tells you: *"शर्मा जी पर अब ₹2,300 बाकी हैं।"*

**Theme:** Livelihoods and small business · Build for Bharat Hackathon (Scaler × Wispr Flow) · Team CookiePookie

## The problem
Construction workers, loaders, painters and farm hands agree their pay **by word of mouth** with a thekedar (contractor). Over 80% of Indian workers have no written contract. When pay is held back or cut, the worker has no proof, and labour helplines say missing evidence is the main reason wage claims fail. Many workers also don't know they are paid below the legal minimum (₹710/day for unskilled work in Delhi, versus ₹400–500 commonly paid at labour chowks).

## What it does (the core flow, all by voice)
1. **Log the day:** tap "बोलो" and speak naturally in Hindi or Hinglish. The app extracts employer, site, date (aaj/kal/parson), hours, agreed rate, amount paid and advance.
2. **Read-back and confirm:** it speaks the entry back. Say **"haan"** to save. Say **"nahi"** and correct just the wrong part ("paisa saade saat sau tha").
3. **Ask for missing details:** if the employer or rate is missing, it asks only for that ("कितने रुपये रोज़ तय हुए थे?").
4. **Tamper-evident record:** each entry stores the transcript, the voice recording, the time, optional location, and a SHA-256 hash chained to the previous entry. Editing any past entry breaks the chain, and the app shows it.
5. **Ask questions:** "kitna baaki hai?", "Sharma ji pe kitna baaki?", "is hafte kitna kamaya?", "kitne din kaam kiya?"
6. **Payments:** "Sharma ji ne aaj paanch sau diye" records a payment.
7. **Minimum-wage check:** warns by voice when the agreed rate is below the state minimum.
8. **"Sharma ji ka case banao":** builds a printable, bilingual wage-claim sheet with per-day evidence, total due and minimum-wage shortfall. It also offers a WhatsApp share and a call to India Labourline (1800 833 9020).

**Handling noise, accents and mixed language:** a live mic level meter; "awaaz saaf nahi aayi" with a retry when audio is too quiet, empty or low-confidence; after two failures it switches to **guided mode**, asking one short question at a time. Hindi number words (sau, hazaar, saade, dhai, dedh), Devanagari and Roman script, and dialect synonyms (tay/fix/baat hui, mila/diya, advance/peshgi/udhaar, thekedar/seth/malik) are all understood. Names match across scripts (Sharma = शर्मा). Nothing is saved without a spoken or tapped confirmation.

## Run it
```bash
docker compose up
```
Open **http://localhost:3000** in **Google Chrome** (desktop or Android). Chrome has the best Hindi speech recognition. Allow microphone access and tap **बोलो**.

- **No keys, no `.env` needed.** Speech uses the browser's Web Speech API (`hi-IN`), speaking uses `speechSynthesis`, and parsing uses the built-in rule-based Hindi/Hinglish parser. Badges at the top show "key not set" for the optional services.
- The app starts with a demo worker (रमेश, Delhi) and a week of entries. **डेमो रीसेट** restores it. **नया उपयोगकर्ता** starts voice onboarding (name, then city).
- No microphone? Open **⌨️ लिखकर बताएं** and type or tap the example sentences. They go through the same flow.

### Optional environment variables
See [`.env.example`](.env.example). All are optional.

| Variable | Effect when set | Fallback when not set |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude parses each sentence (structured output) | Rule-based parser (also used if Claude errors or times out) |
| `ANTHROPIC_MODEL` | Claude model id (default `claude-opus-5-5`) | — |
| `SARVAM_API_KEY` | Sarvam AI Indic speech-to-text on the recorded audio | Browser Web Speech API transcript |
| `SARVAM_STT_MODEL` | Sarvam model (default `saarika:v2.5`) | — |
| `HELPLINE_NUMBER` | Number dialled from the claim sheet | India Labourline 1800 833 9020 |

### Run without Docker
```bash
cd app && npm ci && npm start     # http://localhost:3000
npm test                          # parser unit tests
```

## Architecture
```
Browser (Chrome, mobile-first PWA)
  ├─ Web Speech API (hi-IN) ─ live transcript, 1.5 s silence end-pointing
  ├─ MediaRecorder ─ keeps the original audio as evidence
  ├─ speechSynthesis (hi-IN) ─ every reply is spoken + shown
  └─ conversation state machine: idle → ask missing → confirm/correct → save
        │  JSON over HTTP
Node.js + Express (app/server.js)
  ├─ lib/parser.js ─ rule-based Hindi/Hinglish parser (numbers, synonyms, dates, names across scripts)
  ├─ lib/llm.js    ─ optional Claude parser, falls back to rules
  ├─ lib/stt.js    ─ optional Sarvam STT
  ├─ lib/store.js  ─ JSON store + SHA-256 hash chain, balances, weekly summary
  └─ lib/minwage.json ─ verified state minimum wages (Delhi), city → state map
Data: Docker volume `hisaab-data` (db.json + audio files). Nothing leaves the server unless the worker shares it.
```

## Honest limits
- Minimum-wage data is included only for Delhi (verified). Other states need their latest notification added to `app/lib/minwage.json`.
- Browser speech recognition quality varies by browser. Firefox and some in-app browsers don't support it, so use Chrome or the typed fallback.
- The diary is the worker's own record, meant for helpline mediation. It is not automatically legal proof.
- Single-user prototype: there is no login yet.
# hisaab-pakka
