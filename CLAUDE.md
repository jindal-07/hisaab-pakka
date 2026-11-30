# Build for Bharat Hackathon (Scaler × Wispr Flow): Project Context

## Team
- Team name: **CookiePookie**. Team lead: Harsh Jindal, who submits (as of 30 Nov; Radhika Audichya is no longer on the team). One submission per team; only one Submit.

## Timeline (IST)
- Round 1 (Idea → Prompt → Impact) closes **29 Nov, 11:59 pm**
- **Round 2 submission deadline: 30 Nov, 11:59 pm**
- R2 results + finale shortlist: 2 Dec · Finale on campus: 13 Dec (same idea continues)

## Hard technical requirements (failing = can't advance)
- [ ] Public GitHub repo
- [ ] `docker-compose.yml` at repo root; single `docker compose up`
- [ ] App on a declared port (3000) showing the app, not a default page
- [ ] Starts and shows main screen with NO keys and NO `.env`; key features show "key not set"
- [ ] `.env.example` with every env var as placeholder; never commit real keys
- [ ] ~300+ lines of own code written during hackathon

## Submission package
1. GitHub repo · 2. YouTube demo ≤ 3 min (real voice interaction) · 3. Pitch deck PDF ≤ 30 pages / ≤ 10 MB, text-readable (problem/solution, users + market, dependencies + cost/availability risks + fallbacks, GTM) · 4. Optional live link

## Our idea
- **Name:** Hisaab Pakka (हिसाब पक्का), a voice-first wage diary for daily-wage workers
- **Theme:** 4. Livelihoods and small business
- **Problem / user:** daily-wage workers (construction, loading, farm, domestic) agree their pay verbally with a thekedar. When they are underpaid or not paid, they have no proof, and helpline cases fail for lack of evidence.
- **Why voice:** users have low literacy and cheap phones and are tired at day's end. A 10-second Hindi voice note replaces a form they would never type, and the audio itself is evidence.
- **Core flow:** the worker speaks about the day → the app parses employer/site/hours/rate/paid/advance → confirms by voice ("haan/nahi") → saves a tamper-evident (hash-chained) entry → "kitna baaki?" gives a spoken balance; "case banao" produces a claim-sheet PDF + WhatsApp share + helpline call.
- **Languages:** Hindi + Hinglish (hi-IN) first
- **Stack:** Node.js + Express, JSON-file store with SHA-256 hash chain (Docker volume), vanilla JS mobile-first PWA, Docker Compose on port 3000. STT: browser Web Speech API (no key) → optional Sarvam. Parser: rule-based Hindi/Hinglish (no key) → optional Claude. TTS: browser speechSynthesis.
- **Code map:** `app/server.js` (API), `app/lib/parser.js` (rule parser + tests in `app/test`), `app/lib/store.js` (hash chain), `app/public/app.js` (voice state machine), `app/public/case.html` (claim sheet).
- Full write-up: [ROUND1_IDEA.md](ROUND1_IDEA.md)

## Working agreements for Claude Code
- Optimize for one end-to-end voice flow that works without keys, rather than breadth of features.
- Every change must keep `docker compose up` green from a clean clone with no `.env`.
- Don't commit secrets; update `.env.example` whenever an env var is added.
- Keep README and deck talking points in sync with what actually works.
