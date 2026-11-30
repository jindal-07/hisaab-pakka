# Round 1 — CookiePookie: **Hisaab Pakka** (हिसाब पक्का)

*Bolo, aur apni mazdoori ka saboot banao.* — "Speak, and turn your wages into proof."

**Theme:** 4. Livelihoods and small business (it also fits 1. Public infrastructure and civic services, via labour grievance)

---

## 1. IDEA

### The problem
Daily-wage workers in India (construction, loading, painting, farm work, domestic work) agree their pay **by word of mouth** with a thekedar, and nothing is written down. When the thekedar holds back money, pays less than agreed, or simply disappears, the worker has **no proof**.

- Over **80% of Indian workers have no written work contract** (Newsclick).
- In 2022, **70% of construction workers did not get the minimum wage** (ILO, via IDR).
- In Delhi the legal unskilled minimum wage is ₹710 a day, but workers at labour chowks accept ₹400–500 (IDR, 2025).
- Labour helplines get thousands of wage-theft calls. Aajeevika's Rajasthan helpline gets **up to 5,000 calls a month**, and India Labourline registered **3,600 cases worth ₹8 crore in 9 months**. Yet only about a quarter of the money is ever recovered.
- **The main reason cases fail is missing evidence.** Aajeevika says the "lack of evidence and records makes it nearly impossible for workers to assert their claims". Kerala's labour adalat found that workers "have no proof of the work they do" and often don't know the full name of their employer.

### Why existing tools don't solve it
- Wage and attendance apps (WorkPe, LabourLekka, Bettamint) are built for the **employer or contractor**. They keep the contractor's version of the record, not the worker's.
- Voice AI efforts in India (Bhashini/VoicERA, Udhavi, Jugalbandi, ASHABot) cover **scheme discovery, Q&A or banking**. None of them help a worker **build evidence**.
- Typing a diary is not realistic for this user. Rural computer literacy is 18%, and 64% of women cannot send an email. Workers are tired at the end of the day, have low literacy, and use cheap phones. **They will, however, send a voice note.**

### The solution
Hisaab Pakka is a **worker-owned, voice-first wage diary**. Each evening the worker speaks for 10 seconds in Hindi or Hinglish:

> "Aaj Sharma thekedar ki site pe kaam kiya, Sector 62 Noida, aath ghante, saat sau tay hua tha, do sau advance mila."

The app then:
1. **Turns the speech into a structured entry:** employer, site, hours, agreed rate, amount paid, advance. It reads the entry back by voice for a "haan / nahi" confirmation.
2. **Stamps the record automatically** with date, time, optional GPS, and the original audio. Each entry is hash-chained to the one before, so the log can't be quietly edited later. This is what makes it **evidence** rather than just a note.
3. **Keeps a running balance** that the worker can ask about by voice: "Sharma ji pe kitna baaki hai?" → "Sharma ji pe ₹2,300 baaki hai, 4 din ka."
4. **Flags underpayment** by comparing the agreed rate with the state minimum wage: "Aapko ₹500 mil raha hai, Delhi mein kam se kam ₹710 hai."
5. **Builds the case in one voice command.** "Mera case banao" produces a dated, itemised claim sheet (a PDF with a WhatsApp-shareable summary) in the format a labour helpline or the labour department needs, plus a tap-to-call link to India Labourline or the state helpline.

### Why voice makes it better
The main task is daily logging, and it is done **entirely by speaking**. Voice turns a chore the worker would skip (typing a structured form) into a 10-second habit. It works for people who cannot read, and the raw voice recording is itself stronger evidence than typed text.

### Core flow (one sentence)
The worker speaks about the day → the app confirms the parsed entry by voice → it is saved as a tamper-evident record → the worker asks "kitna baaki?" or "case banao" and gets a spoken answer or a claim sheet to share.

### Who it's for and how big the market is
- **Primary users:** about **31.9 crore unorganised workers registered on e-Shram** (Aug 2026), of which roughly 5–7 crore are construction and daily-wage workers.
- **Distribution partners (B2B2C):** labour helplines (India Labourline, Aajeevika), worker unions, construction worker welfare boards, migrant-worker NGOs, and CSR programmes. They need clean case data, and today they collect it manually over the phone.

---

## 2. PROMPT (the build prompt for the coding tool, dictated via Wispr Flow)

> Build a web app called **Hisaab Pakka**, a voice-first wage diary for Indian daily-wage workers. Stack: a Node.js + Express backend and a single-page frontend (vanilla JS or React), packaged in a `docker-compose.yml` at the repo root and served on port 3000. The app must start and show its main screen with **no API keys and no .env file**.
>
> **Main screen:** one large mic button labelled "Bolo" and a list of today's entries. No typing is required anywhere in the main flow.
>
> **Speech to text:** use the browser Web Speech API with `hi-IN` as the default, so no key is needed. If `SARVAM_API_KEY` or `OPENAI_API_KEY` is set, upload the audio to that STT provider instead. Show a "key not set — using browser speech" badge when no key is configured.
>
> **Parsing:** extract `{employer, site, date, hours, agreed_rate, amount_paid, advance}` from Hindi/Hinglish text. Include a rule-based parser that needs no key and handles Hindi number words (sau, hazaar, dhai sau…) and patterns such as "X thekedar", "Y tay hua", "Z mila". If `ANTHROPIC_API_KEY` is set, use an LLM for parsing and fall back to the rule-based parser on any error.
>
> **Confirmation:** read the parsed entry back with browser speechSynthesis in Hindi, then listen for "haan" or "nahi". On "nahi", ask which field is wrong and let the worker correct it by voice.
>
> **Storage:** SQLite. Store the transcript, the audio blob, a timestamp, optional geolocation, and `hash = sha256(prev_hash + entry_json)` to form a tamper-evident chain. Add an endpoint that verifies the chain.
>
> **Voice queries:** "kitna baaki hai", "<name> pe kitna baaki", "is hafte kitna kamaya". Answer by voice and on screen.
>
> **Minimum wage check:** load a JSON table of state unskilled minimum wages. Warn by voice when the agreed rate is below the minimum.
>
> **"Case banao":** generate a printable claim sheet (HTML-to-PDF) listing the worker, the employer, each day's entry with timestamps and hashes, the total due, and the minimum-wage gap. Add a WhatsApp share link and a tap-to-call link for India Labourline.
>
> Also seed demo data so evaluators see a populated diary, write a README covering the theme, setup and architecture, and add a `.env.example` listing every optional key.

---

## 3. IMPACT

| Who | Before | With Hisaab Pakka |
|---|---|---|
| Worker | No proof, so wages are lost. Disputes turn into "your word against mine". | A timestamped voice record for every day of work, and a claim sheet in one voice command. |
| Helpline or NGO counsellor | Spends 20–30 minutes on the phone rebuilding dates and amounts from memory. | Receives an itemised claim with a verifiable chain, so mediation is faster and more cases succeed. |
| Thekedar | Faces no cost for underpaying. | Knows the worker is keeping a record, which deters underpayment in the first place. |

**Measurable outcomes (pilot targets):**
- Under 15 seconds per daily entry, and at least 70% of entries confirmed on the first attempt.
- More helpline cases closed with a recovery, compared with the current baseline (about ₹2.1 cr recovered of ₹8 cr claimed, roughly 26%, India Labourline 2022).
- Workers learn whether they are getting the legal minimum wage. Most currently don't know.
- Long term, the worker's own work history becomes **proof of income** for e-Shram benefits, welfare-board registration, and microloans.

**Go-to-market:** pilot with one labour chowk in Delhi-NCR, together with a worker NGO or India Labourline. Counsellors onboard workers during their existing calls, and later NGO or CSR licences pay for the case dashboard. The app stays free for workers.

**Dependencies, risks and fallbacks:**
- **Speech-to-text:** browser Web Speech (free) → Sarvam/Bhashini (Indic, low cost) → Whisper. Without keys the app degrades to browser speech, so it never stops working.
- **Parser:** the rule-based parser works offline, and the LLM is optional.
- **Phones:** the app is a PWA and works offline; entries sync later.
- **Privacy:** data stays on the device by default, sharing happens only when the worker chooses, and no employer can access it.

---

## Sources
- [IDR — Delhi labour chowks (₹710 vs ₹400)](https://idronline.org/article/livelihoods/no-shade-no-security-the-crisis-at-delhis-labour-chowks/)
- [IDR — Labour codes & informal workers (ILO 70% construction)](https://idronline.org/article/rights/do-indias-labour-codes-address-informal-workers-needs/)
- [Scroll — Helpline recovering wages (3,600 cases, ₹8 cr / ₹2.1 cr)](https://scroll.in/article/1029692/rs-2-crore-in-9-months-a-helpline-is-assisting-workers-in-recovering-wages)
- [Aajeevika Bureau — lack of evidence](https://aajeevika.org/what-we-do-program/)
- [South First — Kerala ₹1.3 cr wage theft, no proof](https://thesouthfirst.com/news/helpline-unveils-₹1-3-crore-wage-theft-from-migrant-labourers-in-kerala-over-14-months)
- [Organiser — e-Shram 31.89 crore](https://organiser.org/2026/08/29/377578/bharat/five-years-of-e-shram-31-89-crore-unorganised-workers-join-indias-digital-social-security-net/)
- [Newslaundry — digital skills gender gap](https://www.newslaundry.com/2025/06/30/why-india-needs-to-urgently-address-gender-gap-in-digital-skills)
- [ThePrint — voice banking for low-literate users](https://theprint.in/ground-reports/voice-based-banking-for-low-literate-indians/2610584)
