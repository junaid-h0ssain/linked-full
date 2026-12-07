// LIG Full - copies a whole LinkedIn profile.
// mode: 'row' (one tab-separated row), 'text' (readable text), 'header' (column names)
async function grabFull(mode) {
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  const toast = (msg, ok, keep) => {
    let d = document.getElementById('ligf-toast');
    if (!d) { d = document.createElement('div'); d.id = 'ligf-toast'; document.body.appendChild(d); }
    d.textContent = msg;
    d.style.cssText = 'position:fixed;top:20px;right:20px;z-index:2147483647;max-width:440px;padding:12px 16px;border-radius:8px;font:600 14px system-ui,sans-serif;color:#fff;box-shadow:0 4px 14px rgba(0,0,0,.3);background:' + (ok === null ? '#0a66c2' : ok ? '#057642' : '#b24020');
    clearTimeout(d._t);
    if (!keep) d._t = setTimeout(() => d.remove(), 4500);
  };

  const copy = async text => {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  };

  // ---------- Columns (delete or reorder lines here to change what gets copied) ----------
  const expStr = e => e.title + (e.company ? ' @ ' + e.company : '') + (e.dates ? ' (' + e.dates + ')' : '');
  const FIELDS = [
    ['Profile link', d => d.link],
    ['Name', d => d.name],
    ['Connection', d => d.connection],
    ['Headline', d => d.headline],
    ['Location', d => d.location],
    ['Followers / connections', d => d.followers],
    ['Current role', d => d.curRole],
    ['Current company', d => d.curCompany],
    ['Current since', d => d.curSince],
    ['About', d => d.about],
    ['Experience', d => d.exp.map(expStr).join(' | ')],
    ['Education', d => d.edu.join(' | ')],
    ['Skills', d => d.skills.join(', ')],
    ['Languages', d => d.langs.join(', ')],
    ['Certifications', d => d.certs.join(' | ')],
    ['Volunteering', d => d.vol.join(' | ')],
    ['Recommendations received', d => d.recs]
  ];

  if (mode === 'header') {
    await copy(FIELDS.map(f => f[0]).join('\t'));
    toast('LIG Full: header row copied (' + FIELDS.length + ' columns)', true);
    return;
  }

  if (!/linkedin\.com\/in\//.test(location.href)) {
    toast('LIG Full: open a LinkedIn profile (/in/...) first', false);
    return;
  }

  // ---------- Read the page as clean visible lines ----------
  const linesOf = root => {
    const out = [];
    let cur = '';
    const flush = () => {
      let t = clean(cur); cur = '';
      if (!t) return;
      const h = t.length / 2;
      if (Number.isInteger(h) && h > 1 && t.slice(0, h) === t.slice(h)) t = t.slice(0, h);
      out.push(t);
    };
    (function walk(n) {
      if (n.nodeType === 3) { cur += n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      if (/^(SCRIPT|STYLE|SVG|NOSCRIPT|BUTTON)$/i.test(n.tagName)) return;
      const cls = typeof n.className === 'string' ? n.className : '';
      if (/visually-hidden|sr-only/.test(cls)) return;
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden') return;
      const block = cs.display !== 'inline' && cs.display !== 'inline-block' && cs.display !== 'contents';
      if (block) flush();
      n.childNodes.forEach(walk);
      if (block) flush();
    })(root);
    flush();
    return out.filter((l, i) => l !== out[i - 1]);
  };

  // Scroll through the page so LinkedIn loads every section, then come back
  toast('LIG Full: loading profile…', null, true);
  const startY = window.scrollY;
  let lastH = 0, stable = 0;
  for (let i = 0; i < 35; i++) {
    window.scrollBy(0, Math.round(window.innerHeight * 0.9));
    await sleep(400);
    const h = document.documentElement.scrollHeight;
    const atBottom = window.scrollY + window.innerHeight >= h - 4;
    if (atBottom && h === lastH) { if (++stable >= 3) break; } else stable = 0;
    lastH = h;
  }
  window.scrollTo(0, startY);

  const lines = linesOf(document.querySelector('main') || document.body);

  // ---------- Split into sections ----------
  const HEAD_RE = /^(About|Featured|Activity|Experience|Education|Licenses (?:&|and) certifications|Volunteering|Volunteer experience|Projects|Skills|Recommendations|Courses|Honors (?:&|and) awards|Publications|Languages|Organizations|Patents|Test scores|Interests|Causes)(?:\s*\(\d+\))?$/i;
  const keyOf = l => {
    const m = l.match(HEAD_RE);
    if (!m) return null;
    const k = m[1].toLowerCase().replace(/\s+/g, ' ');
    if (k.startsWith('licenses')) return 'certifications';
    if (k.startsWith('volunteer')) return 'volunteering';
    if (k.startsWith('honors')) return 'honors';
    return k;
  };
  const marks = [];
  lines.forEach((l, i) => { const k = keyOf(l); if (k) marks.push({ k, i }); });
  const secs = {};
  marks.forEach((m, n) => {
    const end = n + 1 < marks.length ? marks[n + 1].i : lines.length;
    (secs[m.k] = secs[m.k] || []).push(lines.slice(m.i + 1, end));
  });
  const firstHead = marks.length ? marks[0].i : Math.min(lines.length, 40);

  const MON = '(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+';
  const RANGE = '(?:' + MON + ')?\\d{4}\\s*[-\\u2013\\u2014]\\s*(?:Present|(?:' + MON + ')?\\d{4})';
  const dateRe = new RegExp('(?:^|\\s)' + RANGE, 'i');
  const rangeOnlyRe = new RegExp('^' + RANGE + '(?:\\s*[\\u00b7\\u2022].*)?$', 'i');
  const durRe = /^\d+\s*(yrs?|mos?)(\s+\d+\s*mos?)?$/i;
  const typeRe = /^(Full-time|Part-time|Self-employed|Freelance|Contract|Internship|Apprenticeship|Seasonal|Temporary|Casual)$/i;
  const sep = /\s*[\u00b7\u2022]\s*/;
  const noise = /^(Show all.*|Show translation|(…|\.\.\.)?\s*(see )?more|View image)$/i;

  // ---------- Top card ----------
  const d = { link: '', name: '', connection: '', headline: '', location: '', followers: '', about: '', curRole: '', curCompany: '', curSince: '', exp: [], edu: [], skills: [], langs: [], certs: [], vol: [], recs: '' };

  const m = location.pathname.match(/^\/in\/[^\/]+/);
  d.link = location.origin + (m ? m[0] : location.pathname) + '/';
  d.name = clean((document.querySelector('main h1') || {}).textContent);
  if (!d.name) d.name = clean(document.title.replace(/^\(\d+\)\s*/, '').split('|')[0].split(' - ')[0]);

  const nameIdx = Math.max(0, lines.indexOf(d.name));
  const top = lines.slice(nameIdx + 1, Math.max(nameIdx + 1, firstHead));
  const degLine = top.find(l => /^[\u00b7\u2022]?\s*(1st|2nd|3rd\+?)$/.test(l));
  if (degLine) d.connection = degLine.replace(/[\u00b7\u2022\s]/g, '');
  const rest = top.filter(l => l !== degLine && !/^[\u00b7\u2022]$/.test(l) && !/^\(.{2,20}\)$/.test(l));
  d.headline = rest[0] || '';
  const ci = rest.findIndex(l => /^Contact info$/i.test(l));
  d.location = ci > 1 ? rest[ci - 1] : '';
  const fol = [];
  rest.forEach(l => { const mm = l.match(/[\d.,]+[KM+]?\s*(followers|connections)/gi); if (mm) fol.push(...mm); });
  d.followers = [...new Set(fol.map(clean))].join(' · ');

  // ---------- About ----------
  const about = (secs['about'] || [])[0] || [];
  d.about = clean(about.filter(l => !noise.test(l)).join(' '));

  // ---------- Experience (handles one role per company AND several roles under one company) ----------
  const expSegs = secs['experience'] || [];
  const expSeg = expSegs.find(s => s.some(l => dateRe.test(l))) || [];
  let group = '';
  for (let i = 0; i < expSeg.length; i++) {
    const l = expSeg[i];
    if (!dateRe.test(l) && !typeRe.test(l) && durRe.test(expSeg[i + 1] || '')) group = l; // "Company" then "6 yrs 3 mos"
    if (!dateRe.test(l)) continue;
    const p1 = expSeg[i - 1] || '', p2 = expSeg[i - 2] || '';
    const parts = p1.split(sep);
    let title, company;
    if (parts.length > 1 && (typeRe.test(parts[parts.length - 1]) || !group)) { title = p2; company = parts[0]; group = ''; }
    else if (group) { title = typeRe.test(p1) ? p2 : p1; company = group; }
    else { title = p2; company = p1; }
    d.exp.push({ title: clean(title), company: clean(company), dates: clean(l.split(sep)[0]) });
  }
  const cur = d.exp.find(e => /present/i.test(e.dates)) || d.exp[0];
  if (cur) {
    d.curRole = cur.title; d.curCompany = cur.company;
    d.curSince = clean(cur.dates.split(/\s*[-\u2013\u2014]\s*/)[0]);
  } else {
    // fallback: "Role @ Company" headline
    const hm = d.headline.split(/\s+(?:@|at)\s+/i);
    if (hm.length > 1) { d.curRole = clean(hm[0]); d.curCompany = clean(hm[1].split('|')[0]); }
  }

  // ---------- Education ----------
  const eduSeg = ((secs['education'] || [])[0] || [])
    .filter(l => !/ logo$/i.test(l) && !/^(Activities and societies|Grade|Skills|Description):?/i.test(l) && !noise.test(l));
  let prev = -1;
  eduSeg.forEach((l, i) => {
    if (!rangeOnlyRe.test(l)) return;
    let school = eduSeg[i - 2], degree = eduSeg[i - 1];
    if (i - 2 <= prev) { school = eduSeg[i - 1]; degree = ''; }
    d.edu.push(clean(school + (degree ? ' — ' + degree : '') + ' (' + l.split(sep)[0] + ')'));
    prev = i;
  });
  if (!d.edu.length && eduSeg.length) d.edu.push(clean(eduSeg[0] + (eduSeg[1] ? ' — ' + eduSeg[1] : '')));

  // ---------- Skills ----------
  d.skills = [...new Set(((secs['skills'] || [])[0] || [])
    .filter(l => !/^Endorsed by/i.test(l) && !/endorsements?$/i.test(l) && !/^\d+\s+(colleagues?|connections?)/i.test(l) && !noise.test(l)))];

  // ---------- Languages ----------
  const langSeg = ((secs['languages'] || [])[0] || []).filter(l => !noise.test(l));
  for (let i = 0; i < langSeg.length; i++) {
    if (/proficiency/i.test(langSeg[i])) continue;
    const nxt = langSeg[i + 1];
    d.langs.push(clean(langSeg[i] + (nxt && /proficiency/i.test(nxt) ? ' (' + nxt.replace(/\s*proficiency$/i, '') + ')' : '')));
  }

  // ---------- Certifications ----------
  const certSeg = ((secs['certifications'] || [])[0] || []).filter(l => !noise.test(l));
  certSeg.forEach((l, i) => { if (/^Issued\s/i.test(l) && i >= 2) d.certs.push(clean(certSeg[i - 2] + ' (' + certSeg[i - 1] + ')')); });

  // ---------- Volunteering ----------
  const volSeg = ((secs['volunteering'] || [])[0] || []).filter(l => !noise.test(l));
  volSeg.forEach((l, i) => { if (dateRe.test(l) && i >= 2) d.vol.push(clean(volSeg[i - 2] + ' @ ' + volSeg[i - 1])); });

  // ---------- Recommendations ----------
  const recSeg = (secs['recommendations'] || [])[0] || [];
  const rm = recSeg.map(l => l.match(/^Received\s*\((\d+)\)/i)).find(Boolean);
  if (rm) d.recs = rm[1];

  // ---------- Output ----------
  const flat = v => {
    let s = clean(String(v || '').replace(/"/g, "'"));
    if (/^[=+\-@]/.test(s)) s = ' ' + s; // keep Sheets from treating text as a formula
    return s;
  };
  const filled = FIELDS.filter(f => clean(String(f[1](d) || ''))).length;
  let out;
  if (mode === 'text') {
    const sec = (title, arr) => (arr.length ? title + '\n' + arr.map(x => '- ' + x).join('\n') + '\n\n' : '');
    out = [
      d.name + (d.headline ? ' — ' + d.headline : ''),
      [d.location, d.followers, d.connection && d.connection + ' connection'].filter(Boolean).join(' · '),
      d.link, ''
    ].filter((x, i) => x || i === 3).join('\n') + '\n' +
      (d.about ? 'ABOUT\n' + d.about + '\n\n' : '') +
      sec('EXPERIENCE', d.exp.map(expStr)) + sec('EDUCATION', d.edu) +
      (d.skills.length ? 'SKILLS\n' + d.skills.join(', ') + '\n\n' : '') +
      sec('LANGUAGES', d.langs) + sec('CERTIFICATIONS', d.certs) + sec('VOLUNTEERING', d.vol) +
      (d.recs ? 'Recommendations received: ' + d.recs + '\n' : '');
    out = out.trim();
  } else {
    out = FIELDS.map(f => flat(f[1](d))).join('\t');
  }
  await copy(out);

  if (!d.exp.length) toast('LIG Full copied ' + filled + '/' + FIELDS.length + ' fields — Experience not found (scroll to it & retry)', false);
  else toast('LIG Full copied ' + d.name + ' — ' + filled + '/' + FIELDS.length + ' fields' + (mode === 'text' ? ' (text)' : ''), true);
}

const MODES = { 'copy-row': 'row', 'copy-text': 'text', 'copy-header': 'header' };
chrome.commands.onCommand.addListener(async command => {
  const mode = MODES[command];
  if (!mode) return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) return;
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: grabFull, args: [mode] });
  } catch (e) {
    console.error('LIG Full error', e);
  }
});
