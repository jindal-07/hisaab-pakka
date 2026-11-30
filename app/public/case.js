'use strict';
(async function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rs = (n) => '₹' + Math.round(n || 0).toLocaleString('en-IN');
  const employer = new URLSearchParams(location.search).get('employer') || '';
  const root = document.getElementById('root');
  const res = await fetch('/api/case?employer=' + encodeURIComponent(employer));
  if (!res.ok) { root.textContent = 'इस ठेकेदार का कोई रिकॉर्ड नहीं मिला। / No records for this employer.'; return; }
  const c = await res.json();
  const b = c.balance;
  const work = c.entries.filter((e) => e.type === 'work');
  const dates = c.entries.map((e) => e.date).sort();
  const fmt = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const rows = c.entries.map((e, i) => {
    const time = new Date(e.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    const evidence = [e.audioFile ? '🎤 audio' : '', e.geo ? `📍 ${e.geo.lat}, ${e.geo.lng}` : '', e.source === 'seed' ? 'demo' : ''].filter(Boolean).join(' · ');
    if (e.type === 'payment') {
      return `<tr><td>${i + 1}</td><td>${fmt(e.date)}</td><td>${time}</td><td colspan="3">Payment received / भुगतान मिला</td><td class="n">${rs(e.amount)}</td><td class="n">—</td><td><span class="tx">“${esc(e.transcript || '')}”</span><br>${evidence}</td><td><code>${e.hash.slice(0, 16)}</code></td></tr>`;
    }
    return `<tr><td>${i + 1}</td><td>${fmt(e.date)}</td><td>${time}</td><td>${esc(e.site || '—')}</td><td class="n">${e.dayFraction === 0.5 ? '½ day' : (e.hours ?? '—') + ' h'}</td><td class="n">${rs(e.rate)}</td><td class="n">${rs(e.paid)}</td><td class="n">${rs(e.advance)}</td><td><span class="tx">“${esc(e.transcript || '')}”</span><br>${evidence}</td><td><code>${e.hash.slice(0, 16)}</code></td></tr>`;
  }).join('');
  const summary = [
    `Wage claim — ${c.profile.name} vs ${c.employer}`,
    `${b.days} days worked (${fmt(dates[0])} – ${fmt(dates[dates.length - 1])}). Earned ${rs(b.earned)}, received ${rs(b.received)}, DUE ${rs(b.due)}.`,
    c.minWageGap > 0 ? `Paid below ${c.minWage.state} minimum wage (${rs(c.minWage.amount)}/day): shortfall ${rs(c.minWageGap)}.` : '',
    `Full record: ${location.href}`,
  ].filter(Boolean).join('\n');
  document.getElementById('wa').href = 'https://wa.me/?text=' + encodeURIComponent(summary);
  document.getElementById('call').href = 'tel:' + c.helpline;
  root.innerHTML = `
    <h1>मज़दूरी बकाया दावा · Wage Claim Sheet</h1>
    <p class="sub">Generated ${new Date(c.generatedAt).toLocaleString('en-IN')} by Hisaab Pakka from the worker's own voice diary.</p>
    <div class="grid">
      <div><div class="k">Worker / मज़दूर</div><div class="v">${esc(c.profile.name)}</div></div>
      <div><div class="k">City / शहर</div><div class="v">${esc(c.profile.city || '—')}${c.profile.state ? ' (' + esc(c.profile.state) + ')' : ''}</div></div>
      <div><div class="k">Employer / ठेकेदार</div><div class="v">${esc(c.employer)}</div></div>
      <div><div class="k">Site(s) / साइट</div><div class="v">${esc(c.sites.join(', ') || '—')}</div></div>
      <div><div class="k">Period / अवधि</div><div class="v">${fmt(dates[0])} – ${fmt(dates[dates.length - 1])}</div></div>
      <div><div class="k">Record integrity / रिकॉर्ड</div><div class="v ${c.chain.ok ? 'ok' : 'bad'}">${c.chain.ok ? '✔ Hash chain verified (' + c.chain.count + ' entries)' : '⚠ Chain broken at #' + c.chain.brokenAt}</div></div>
    </div>
    <div class="totals">
      <div class="t"><div class="k">Days worked / दिन</div><div class="v">${b.days}</div></div>
      <div class="t"><div class="k">Earned (agreed) / बनता</div><div class="v">${rs(b.earned)}</div></div>
      <div class="t"><div class="k">Received / मिला</div><div class="v">${rs(b.received)}</div></div>
      <div class="t due"><div class="k">Amount due / बाकी</div><div class="v">${rs(b.due)}</div></div>
      ${c.minWage ? `<div class="t due"><div class="k">Below min. wage (${rs(c.minWage.amount)}/day) / न्यूनतम से कम</div><div class="v">${rs(c.minWageGap)}</div></div>` : ''}
    </div>
    <div class="scroll"><table>
      <thead><tr><th>#</th><th>Work date</th><th>Recorded at</th><th>Site</th><th>Hours</th><th>Agreed/day</th><th>Paid</th><th>Advance</th><th>Worker's words & evidence</th><th>SHA-256 (first 16)</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <p class="note">
      How to read this record: each line was spoken by the worker into Hisaab Pakka on the day shown, read back to them, and confirmed before saving. Each entry stores the original
      transcript${work.some((e) => e.audioFile) ? ', the voice recording' : ''}, the time it was recorded and, where permitted, the location. Entries are linked in a SHA-256 hash chain
      (each hash covers the previous one), so editing or deleting any past entry is detectable. "Below min. wage" compares the agreed daily rate with the ${c.minWage ? esc(c.minWage.source) : 'state notification'}.
      This sheet is a worker's contemporaneous record intended to support mediation by a labour helpline or the labour department.
      India Labourline (toll-free): 1800 833 9020.
    </p>
    <div class="sign"><div>Worker's signature / thumb impression</div><div>Received by (helpline / labour officer)</div></div>`;
})();
