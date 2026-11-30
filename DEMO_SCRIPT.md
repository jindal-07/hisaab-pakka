# Demo video script (target 2:45, limit 3:00)

**Setup before recording**
- Run `docker compose up`, open http://localhost:3000 in Chrome and allow the mic.
- Click **डेमो रीसेट** so the seed data is fresh (Sharma owes ₹1,900).
- Turn the system volume up so the app's Hindi replies are recorded.
- Record the screen plus mic: QuickTime (File → New Screen Recording, Options → mic) or OBS.
- Narrate in English or Hinglish. Speak the Hindi lines **to the app**.

| Time | Screen | What you say or do |
|---|---|---|
| 0:00–0:20 | Home screen | "Crores of daily-wage workers agree their pay verbally with a thekedar. When they're underpaid, they have no proof, and helpline cases fail for lack of evidence. This is Hisaab Pakka, a wage diary they keep just by speaking." |
| 0:20–0:30 | Point at badges | "It runs with no API keys: browser speech in Hindi, our own Hindi parser. Optional services show 'key not set'." |
| 0:30–1:05 | Tap **बोलो** | Say: **"Aaj Sharma ji ki site pe kaam kiya, Sector 62, aath ghante, paanch sau tay hua, kuch nahi mila."** The app reads it back. Say **"haan"**. It saves and speaks the new balance (₹2,400) and the minimum-wage warning. Narrate: "It understood the employer, site, hours and rate, asked me to confirm, and warned me ₹500 is below Delhi's ₹710 minimum." |
| 1:05–1:35 | Tap **बोलो** | Show correction. Say: **"Kal Verma ji ke yahan kaam kiya, saat sau tay, saat sau mila."** When it reads back, say **"nahi"**, then **"saade saat sau tay tha"**. It updates to ₹750. Say **"haan"**. Narrate: "If it gets something wrong, I just fix that one detail by voice." |
| 1:35–1:50 | Tap **बोलो** | Say: **"Sharma ji ne aaj teen sau diye."** Confirm with "haan". Narrate: "Payments are logged the same way." |
| 1:50–2:05 | Tap **बोलो** | Say: **"Kitna baaki hai?"** It speaks the total and per-employer balance. |
| 2:05–2:35 | Tap **बोलो** | Say: **"Sharma ji ka case banao."** Open the claim sheet: point at the per-day entries with transcripts, the minimum-wage shortfall, and "chain verified". Show the WhatsApp and helpline buttons. "This is what a labour helpline needs, built in one sentence." |
| 2:35–2:45 | Footer, chain status | "Every entry stores the audio and a hash chained to the previous one, so the record can't be quietly edited. Hisaab Pakka: bolo, aur apni mazdoori ka saboot banao." |

**Tips**
- Do a full dry run first. If a line is misheard, the app asks again; keep it in the video, because it shows the noise handling.
- Speak a little slowly and close to the mic. Avoid background noise while recording.
- If the mic fails on camera, use **⌨️ लिखकर बताएं** and tap an example chip; it runs the same flow.
- Upload to YouTube as **Unlisted**, and check the length is under 3:00.
