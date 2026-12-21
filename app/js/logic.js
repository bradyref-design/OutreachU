/* OutreachU rules with no screen or storage code in them: dates, cadence timing,
   personalization and CSV. Runs in the browser (window.OU) and in Node (tests). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.OU = make();
})(typeof self !== 'undefined' ? self : this, function () {
  const pad = n => String(n).padStart(2, '0');
  // Dates are plain local "YYYY-MM-DD" strings, so they sort and compare as text.
  const today = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toUTC = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(toUTC(s) + n * 864e5).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 864e5);

  /* ---- Cadence timing ---- */
  // A LinkedIn message has no day of its own: it follows the connection request and waits for the coach to accept.
  const waits = s => s.type === 'li_message';
  function sortSteps(steps) {
    const timed = steps.filter(s => !waits(s)).map((s, i) => [s, i]).sort((a, b) => a[0].day - b[0].day || a[1] - b[1]).map(x => x[0]);
    const at = timed.findIndex(s => s.type === 'li_connect');
    timed.splice(at < 0 ? timed.length : at + 1, 0, ...steps.filter(waits));
    return timed;
  }

  // The step a coach is waiting on and the date it is due, or null when nothing is left.
  // Later steps keep their spacing from the day the previous one was actually done,
  // so running late never bunches follow-ups together.
  // coach.li_accepted is the day the coach accepted on LinkedIn. noEmail leaves the email steps out.
  const place = (steps, step, due, enr) => {
    if (enr.snooze && enr.snooze > due && (!enr.snoozeStep || enr.snoozeStep === step.id)) due = enr.snooze;
    return { step, due, number: steps.indexOf(step) + 1, total: steps.length };
  };
  function nextStep(enr, cadence, { li_accepted, noEmail } = {}) {
    if (!enr || !cadence || enr.status !== 'active') return null;
    const steps = sortSteps(cadence.steps || []), all = enr.done || [], done = all.filter(d => d.type !== 'li_message');
    const last = done[done.length - 1], seen = new Set(all.map(d => d.stepId));
    const step = steps.find(s => !waits(s) && !seen.has(s.id) && (!last || s.day >= last.day) && !(noEmail && s.type === 'email') && !(li_accepted && s.type === 'li_connect'));
    return step ? place(steps, step, last ? addDays(last.on, step.day - last.day) : addDays(enr.start, step.day - 1), enr) : null;
  }
  // The LinkedIn message: { waiting: true } until the coach accepts, then due that day. It never blocks the other steps.
  function linkedInStep(enr, cadence, { li_accepted } = {}) {
    if (!enr || !cadence || enr.status !== 'active') return null;
    const steps = sortSteps(cadence.steps || []), all = enr.done || [], step = steps.find(s => waits(s) && !all.some(d => d.stepId === s.id));
    if (!step) return null;
    if (li_accepted) return place(steps, step, li_accepted > enr.start ? li_accepted : enr.start, enr);
    const asked = all.find(d => d.type === 'li_connect');
    return asked && !asked.skipped ? { step, waiting: true, since: asked.on } : null;
  }
  const isOver = (enr, cadence, coach) => !nextStep(enr, cadence, coach) && !linkedInStep(enr, cadence, coach);
  const usesLinkedIn = cadence => (cadence?.steps || []).some(s => /^li_/.test(s.type));

  // Start dates that let in at most perDay new coaches a day.
  const staggerStarts = (count, start, perDay) =>
    Array.from({ length: count }, (_, i) => addDays(start, Math.floor(i / Math.max(1, perDay))));

  /* ---- Personalization ---- */
  const FIELDS = {
    coach_last_name: "Coach's last name", coach_name: "Coach's full name", school: 'School',
    why_school: 'Your reason for this school', proof: 'Subject line proof', season_line: 'Season in one sentence', a_position: 'Position with a/an', position_short: 'Position, abbreviated', signature: 'Your signature', first_name: 'Your first name', full_name: 'Your full name',
    grad_year: 'Graduation year', position: 'Position', height: 'Height', weight: 'Weight', gpa: 'GPA',
    high_school: 'High school', hometown: 'Hometown', top_numbers: 'Your top numbers',
    film_link: 'Film link', phone: 'Phone', email: 'Your email'
  };
  function lastName(name) {
    const parts = String(name || '').replace(/^\s*(coach|dr\.?|mr\.?|mrs\.?|ms\.?)\s+/i, '').split(',')[0].trim().split(/\s+/);
    while (parts.length > 1 && /^(jr|sr|ii|iii|iv|v)\.?$/i.test(parts[parts.length - 1])) parts.pop();
    return parts[parts.length - 1] || '';
  }
  // "University of Central Florida" reads as "Central Florida" in a sentence. Athletes can set their own name for a school.
  const shortSchool = s => String(s || '').replace(/^(the )?university of /i, '').replace(/ State University$/i, ' State');
  const withArticle = p => p && ((/^[A-Z]{2,3}\b/.test(p) ? /^[AEFHILMNORSX]/ : /^[aeiou]/i).test(p) ? 'an ' : 'a ') + p;
  // Lowercases "Kicker" but leaves "QB" and other abbreviations alone.
  const spoken = p => String(p || '').trim().split(/\s+/).map(w => /^[A-Z]{2,3}$/.test(w) ? w : w.toLowerCase()).join(' ');
  const SHORT = [[/^kick|^place/i, 'K'], [/punt/i, 'P'], [/snap/i, 'LS'], [/quarterback/i, 'QB'], [/running ?back|tailback/i, 'RB'], [/fullback/i, 'FB'], [/receiver/i, 'WR'], [/tight end/i, 'TE'], [/offensive tackle/i, 'OT'], [/offensive guard/i, 'OG'], [/^center/i, 'C'], [/offensive line/i, 'OL'],
    [/defensive end/i, 'DE'], [/defensive tackle|nose/i, 'DT'], [/defensive line/i, 'DL'], [/edge/i, 'EDGE'], [/linebacker/i, 'LB'], [/corner/i, 'CB'], [/safety/i, 'S'], [/defensive back/i, 'DB'], [/athlete/i, 'ATH']];
  // "Kicker / Punter" becomes "K/P". Anything unknown is left as written.
  const shortPosition = p => String(p || '').split(/\s*(?:\/|,|&|\band\b)\s*/).filter(Boolean).map(x => (SHORT.find(s => s[0].test(x)) || [0, x.trim()])[1]).join('/');
  const filmLink = p => ((p.films || []).find(f => f.url) || {}).url;
  // The signature, line by line. The first line is the name.
  const signatureLines = (p = {}) => p.name ? [p.name, [p.grad_year, p.position].filter(Boolean).join(' '), p.high_school, [p.height, p.weight, p.gpa && p.gpa + ' GPA'].filter(Boolean).join(', '), filmLink(p) && 'Film: ' + filmLink(p), p.phone].filter(Boolean) : [];
  function mergeValues(profile = {}, coach = {}) {
    const p = profile, metrics = (p.metrics || []).filter(m => m.label && m.value);
    return {
      coach_last_name: lastName(coach.coach_name), coach_name: coach.coach_name, school: coach.nick || shortSchool(coach.school), why_school: sentence(coach.why),
      proof: p.proof, season_line: sentence(p.season_line), a_position: withArticle(spoken(p.position)),
      first_name: String(p.name || '').trim().split(/\s+/)[0], full_name: p.name, grad_year: p.grad_year,
      position: spoken(p.position), height: p.height, weight: p.weight, gpa: p.gpa,
      high_school: String(p.high_school || '').replace(/ (senior )?high( school)?$/i, ''), hometown: p.hometown,
      top_numbers: metrics.slice(0, 3).map(m => `${m.label}: ${m.value}`).join(', '),
      film_link: filmLink(p), position_short: shortPosition(p.position),
      // The message already has the film link. Once the full signature is set up in Gmail, the message itself only needs a first name.
      signature: p.sig_on ? String(p.name || '').trim().split(/\s+/)[0] : signatureLines(p).filter(l => !l.startsWith('Film: ')).join('\n'), phone: p.phone, email: p.email
    };
  }
  // Fills {{fields}}. An unknown or empty one stays visible in the text and is listed in missing.
  function fill(text, values) {
    const missing = [];
    const out = String(text || '').replace(/\{\{\s*(\w+)\s*\}\}/g, (all, key) => {
      const v = String(values[key] ?? '').trim();
      if (v) return v;
      if (!missing.includes(key)) missing.push(key);
      return `{{${key}}}`;
    });
    return { text: out, missing };
  }

  const sentence = s => { s = String(s || '').trim(); return s && !/[.!?]$/.test(s) ? s + '.' : s; };

  /* ---- Writing checks ----
     stop: the email is held until it is fixed. fix: advice only. */
  const BANNED = [/\bhop(e|ing) (that )?(this|my) (e-?mail|message|note|letter)\b[^.!?\n]*/i, /\bhop(e|ing) (that )?(you(['’]re| are)?|all is|your)\b[^.!?\n]*\b(well|day|week|weekend|good|great|enjoy\w*)\b/i,
    /\bmy name is\b/i, /\bfor those of you who don['’]?t know me\b/i, /\bto whom it may concern\b/i];
  const TIRED = [/\bi(['’]m| am) (writing|reaching out|emailing)\b/i, /\bjust (wanted to|checking in|following up|circling back|touching base)\b/i, /\b(circl|touch)ing (back|base)\b/i, /\bintroduce myself\b/i, /\btime and consideration\b/i, /\b(dream school|it would be an honor|hard ?work(er|ing)|passionate about)\b/i];
  const GENERIC = /\b(great|amazing|awesome|incredible|excellent|top|good|best|love|respect|admire|like|rich|strong|winning)\b[^.]{0,30}\b(program|school|university|team|culture|tradition|history|academics|coaching staff|facilities|football|campus)\b/i;
  const CONCRETE = /\d|\b(los(e|es|ing|t)|graduat\w*|senior|junior|portal|transfer\w*|roster|depth|sign(ed|ing)|commit\w*|camp|visit\w*|watch\w*|game|hired?|scheme|carried|starter|starting|major|against|need\w*)\b/i;
  const words = s => (String(s || '').replace(/https?:\/\/\S+/g, '').match(/[\w'’%/.-]*\w[\w'’%/.-]*/g) || []).length;

  // Is this a reason only this program would get? Returns what is wrong, or ''.
  function reasonProblem(why, school, alsoAt) {
    if (!String(why || '').trim()) return `Add your reason for ${school}.`;
    if (alsoAt) return `You gave ${alsoAt} the same reason. Find something that is only true of ${school}.`;
    if (words(why) < 5) return 'Your reason is too short. Say what you saw in one full sentence.';
    if (GENERIC.test(why) && !CONCRETE.test(why)) return `Your reason could be said about any school. Name something you saw at ${school}.`;
    return '';
  }
  // first: the opening email to a coach, which needs a reason, proof and an ask.
  function review({ subject = '', body = '', first = false, why, school, alsoAt, template = false, limit = 100 }) {
    const out = [], stop = text => out.push({ level: 'stop', text }), fix = text => out.push({ level: 'fix', text });
    const all = subject + '\n' + body, n = words(body);
    for (const re of BANNED) { const m = all.match(re); if (m) { stop(`Cut "${m[0].trim()}". Coaches see that line all day.`); } }
    for (const re of TIRED) { const m = all.match(re); if (m) fix(`"${m[0].trim()}" is filler. Say the thing itself.`); }
    if (n > limit) fix(`This is ${n} words. Aim for under ${limit} so a coach can read it on a phone.`);
    if (first) {
      if (!template) {
        const p = reasonProblem(why, school, alsoAt); if (p) stop(p);
        else if (!body.includes(String(why).trim().replace(/[.!?]$/, ''))) fix('Your reason for this school is not in the message as you wrote it. Check that it still says something only this coach would get.');
      }
      if (!subject.trim()) stop('Add a subject. Your best proof in a few words works well.');
      else if (words(subject) > 9) fix('Shorten the subject to a few words.');
      if (subject.trim() && !/\b20\d\d\b|grad_year/.test(subject)) fix('Put your class year in the subject. Coaches sort by it first.');
      if (/\b(recruit\w*|prospect|interested|introduction|student[- ]athlete)\b/i.test(subject)) fix('Make the subject something you have done, not what you want.');
      if (!/\d/.test(body.replace(/https?:\S+/g, '').replace(/\b20\d\d\b/g, '')) && !/season_line|top_numbers/.test(body)) fix('Add one or two real numbers.');
      if (!/https?:\/\/|film_link/.test(body)) fix('Add your film link.');
      if (!/\?|\b(phone|call|talk|know what)\b/i.test(body)) fix('End with one easy thing for the coach to answer.');
    }
    return out;
  }

  /* ---- Coaches and CSV ---- */
  const COLUMNS = ['school', 'division', 'conference', 'state', 'sport', 'coach_name', 'title', 'email', 'source_url', 'collected_on', 'email_status', 'email_note'];
  // How far an address can be trusted. No status means a person typed it in.
  const EMAIL_STATUS = ['posted', 'guessed', 'shared', 'none', 'confirmed', 'bounced'];
  const validEmail = s => /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[a-z]{2,}$/i.test(s || '');
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function parseCSV(text) {
    const rows = []; let row = [], cell = '', quoted = false;
    text = String(text).replace(/^\uFEFF/, '');
    const delim = (text.split(/\r?\n/)[0].match(/\t/g) || []).length > 2 ? '\t' : ',';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') quoted = false;
        else cell += c;
      } else if (c === '"' && !cell) quoted = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  const ALIAS = { name: 'coach_name', coach: 'coach_name', full_name: 'coach_name', email_address: 'email', university: 'school', college: 'school', role: 'title', position: 'title', source: 'source_url', url: 'source_url' };

  const personKeys = c => [
    // Many coaches can sit behind one shared inbox, so there the full name has to match.
    c.email && `e|${c.email.toLowerCase()}|${c.email_status === 'shared' ? norm(c.coach_name) : lastName(c.coach_name).toLowerCase()}`,
    c.coach_name && c.school && `n|${norm(c.school)}|${norm(c.coach_name)}|${norm(c.sport)}`
  ].filter(Boolean);

  // Merges an imported row into a saved coach. A weaker address never replaces a better one,
  // and a guess that already bounced does not come back.
  function mergeCoach(old, row) {
    const next = { ...old, ...row, id: old.id };
    const same = row.email && old.email && row.email.toLowerCase() === old.email.toLowerCase();
    const weak = !row.email || row.email_status === 'guessed' || row.email_status === 'shared';
    const settled = old.email && old.email_status !== 'guessed' && old.email_status !== 'bounced';
    const keep = !row.email ? !!old.email : same ? ['confirmed', 'bounced'].includes(old.email_status) || (weak && old.email_status === 'posted') || !row.email_status
      : weak && settled && !(old.email_status === 'shared' && row.email_status === 'shared');
    if (keep) { next.email = old.email; if (old.email_status) next.email_status = old.email_status; else delete next.email_status; if (old.email_note) next.email_note = old.email_note; else delete next.email_note; }
    else if (row.email) { if (!row.email_status) delete next.email_status; if (!row.email_note) delete next.email_note; }
    return next;
  }

  // Compares a CSV with the coaches already saved. Changes nothing itself.
  function planImport(text, existing, makeId) {
    const rows = parseCSV(text);
    if (rows.length < 2) return { error: 'This file has no coaches in it. It needs a header row and at least one coach.' };
    const head = rows[0].map(h => { const k = h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); return COLUMNS.includes(k) ? k : ALIAS[k] || ''; });
    if (!head.includes('school') || !(head.includes('coach_name') || head.includes('email')))
      return { error: 'This file needs a "school" column and a "coach_name" or "email" column.' };
    const index = new Map(), out = { add: [], update: [], same: 0, skipped: [], noEmail: 0, guessed: 0, shared: 0 }, touched = new Map();
    existing.forEach(c => personKeys(c).forEach(k => index.set(k, c)));
    rows.slice(1).forEach((r, i) => {
      const c = {};
      head.forEach((k, j) => { const v = (r[j] || '').trim(); if (k && v && !c[k]) c[k] = v; });
      if (!c.school || !(c.coach_name || c.email)) { out.skipped.push({ line: i + 2, why: 'no school, or no coach name or email' }); return; }
      if (c.email) c.email = c.email.replace(/^mailto:/i, '');
      if (c.email && !validEmail(c.email)) { out.skipped.push({ line: i + 2, why: `"${c.email}" is not a full email address, so the coach was kept without one`, kept: true }); delete c.email; }
      if (c.email_status) { c.email_status = c.email_status.toLowerCase(); if (!EMAIL_STATUS.includes(c.email_status)) delete c.email_status; }
      if (!c.email) { delete c.email_status; out.noEmail++; }
      else if (c.email_status === 'none') delete c.email_status;
      if (c.email_status === 'guessed') out.guessed++;
      if (c.email_status === 'shared') out.shared++;
      const old = personKeys(c).map(k => index.get(k)).find(Boolean);
      if (!old) { c.id = makeId(); out.add.push(c); touched.set(c.id, c); personKeys(c).forEach(k => index.set(k, c)); return; }
      const merged = mergeCoach(old, c);
      if (!Object.keys({ ...old, ...merged }).some(k => merged[k] !== old[k])) { out.same++; return; }
      if (touched.has(old.id)) { const t = touched.get(old.id); if (!merged.email_status) delete t.email_status; if (!merged.email_note) delete t.email_note; Object.assign(t, merged); return; }
      out.update.push(merged); touched.set(old.id, merged); personKeys(merged).forEach(k => index.set(k, merged));
    });
    return out;
  }

  /* ---- The built-in coach directory ----
     Everyone gets the same read-only list (data/coaches.csv). What an athlete adds
     (notes, stage, a corrected email) is saved separately under the same coach id,
     and the two are joined here each time, so replacing the list can't erase anyone's work. */
  function readDirectory(text) {
    const rows = parseCSV(text), head = (rows.shift() || []).map(h => h.trim().toLowerCase()), seen = new Set(), out = [];
    if (!head.includes('school') || !head.includes('coach_name')) throw new Error('The coach directory is missing its columns');
    for (const r of rows) {
      const get = k => (r[head.indexOf(k)] || '').trim(), c = {};
      for (const k of COLUMNS) if (get(k)) c[k] = get(k);
      if (!c.school || !(c.coach_name || c.email)) continue;
      if (!validEmail(c.email)) { delete c.email; delete c.email_status; delete c.email_note; }
      if (!EMAIL_STATUS.includes(c.email_status) || c.email_status === 'none') delete c.email_status;
      c.id = (get('coach_id') || [c.school, c.coach_name || c.title || c.email, c.sport].map(x => norm(x).replace(/ /g, '-')).join('.')).replace(/[^\w.:-]/g, '_');
      if (get('status').toLowerCase() === 'left') c.gone = true;
      if (seen.has(c.id)) continue;
      seen.add(c.id); out.push(c);
    }
    return out;
  }
  function overlay(rec, row) {
    const mine = new Set(rec.mine || []), out = { ...rec, listed: true };
    for (const k of COLUMNS) if (!/^email/.test(k) && !mine.has(k) && row[k]) out[k] = row[k];
    if (row.gone) out.gone = true;
    // An address the athlete typed or that a coach answered from always stands.
    const own = mine.has('email') || (rec.email && (!rec.email_status || rec.email_status === 'confirmed'));
    if (!own) { const m = mergeCoach(rec, row); for (const k of ['email', 'email_status', 'email_note']) if (m[k]) out[k] = m[k]; else delete out[k]; }
    return out;
  }
  // The athlete's records joined with the directory. People who left a school are shown
  // only to athletes who already had something saved about them.
  function joinDirectory(records, rows) {
    const byId = new Map(rows.map(r => [r.id, r])), byKey = new Map(), used = new Set(), found = new Map();
    rows.forEach(r => personKeys(r).forEach(k => { if (!byKey.has(k) || byKey.get(k).gone) byKey.set(k, r); }));
    const claim = (rec, row) => { if (row && !used.has(row.id)) { used.add(row.id); found.set(rec.id, row); } };
    records.forEach(rec => claim(rec, byId.get(rec.id)));
    records.forEach(rec => { if (!found.has(rec.id) && !rec.demo) claim(rec, personKeys(rec).map(k => byKey.get(k)).find(Boolean)); });
    return [...records.map(rec => found.has(rec.id) ? overlay(rec, found.get(rec.id)) : rec), ...rows.filter(r => !used.has(r.id) && !r.gone).map(r => ({ ...r, listed: true }))];
  }

  function toCSV(coaches, columns = COLUMNS) {
    // A leading = + - @ would run as a formula in a spreadsheet, so it is made plain text.
    const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
    return [columns.join(','), ...coaches.map(c => columns.map(k => q(c[k])).join(','))].join('\r\n') + '\r\n';
  }

  const isSpecialTeams = c => /special|kick|punt|snap/i.test(c.title || '');

  return { today, addDays, daysBetween, sortSteps, nextStep, linkedInStep, isOver, usesLinkedIn, staggerStarts, FIELDS, lastName, mergeValues, shortPosition, signatureLines, filmLink, fill, shortSchool, review, reasonProblem, words, COLUMNS, EMAIL_STATUS, mergeCoach, validEmail, parseCSV, planImport, readDirectory, joinDirectory, toCSV, isSpecialTeams };
});
