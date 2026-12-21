/* Screens and actions. State lives in Store; `ui` holds only what is on screen. */
{
const $ = s => document.querySelector(s), main = $('#main'), nav = $('#nav'), dialog = $('#dialog');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => crypto.randomUUID ? crypto.randomUUID().slice(0, 13) : 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const link = u => /^https:\/\//i.test(u || '') ? u : '';
const plural = (n, w, many = (/(s|ch)$/.test(w) ? w + 'es' : w + 's')) => `${n.toLocaleString()} ${n === 1 ? w : many}`;
const opt = (v, label, cur) => `<option value="${esc(v)}"${String(v) === String(cur ?? '') ? ' selected' : ''}>${esc(label)}</option>`;
const nice = d => { const n = OU.daysBetween(OU.today(), d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }); };

const VIEWS = { today: 'Today', coaches: 'Coaches', cadences: 'Cadences', profile: 'Profile', progress: 'Progress' };
const TYPES = { email: 'Email', call: 'Call', li_connect: 'LinkedIn request', li_message: 'LinkedIn message', social: 'Social', task: 'Task' };
const letter = t => /^li/.test(t) ? 'in' : TYPES[t][0];
const STAGES = { replied: 'Replied', talking: 'Talking', visit: 'Camp or visit', offer: 'Offer', closed: 'Not a fit' };
const PAGE = 50;
const EMAIL = { posted: 'On the school website', confirmed: 'Confirmed, the coach replied', shared: 'Shared office address', guessed: 'Guess, may not reach anyone', bounced: 'Bounced, does not work' };
const emailTag = c => !c.email ? '' : { guessed: '<span class="tag guess">Guess</span>', shared: '<span class="tag">Shared office</span>', bounced: '<span class="tag late">Bounced</span>' }[c.email_status] || '';
const basis = c => c.email_note ? `Where it came from: ${esc(c.email_note.replace(/[.\s]*$/, '.'))} ` : '';
const canEmail = c => !!c?.email && c.email_status !== 'bounced';
let ui = { task: null, cadence: null, step: null, drafts: {}, f: {}, page: 1, picked: [], form: null };
let state = 'loading', problem = '', plan = null, lastUndo = null, toastTimer;

/* ---- Reading the data ---- */
const profile = () => Store.get('profile', 'me') || { id: 'me', metrics: [], films: [] };
const cadences = () => Store.all('cadence').sort((a, b) => a.name.localeCompare(b.name));
// The built-in directory joined with what this athlete has saved. Read coaches only through these.
let directory = [], joined = { rev: -1 };
function coachIndex() {
  if (joined.rev !== Store.rev || joined.from !== directory) { const list = OU.joinDirectory(Store.all('coach'), directory); joined = { rev: Store.rev, from: directory, list, byId: new Map(list.map(c => [c.id, c])) }; }
  return joined;
}
const allCoaches = () => coachIndex().list, coachById = id => coachIndex().byId.get(id);
const saveCoach = c => { const { listed, gone, ...rec } = c; Store.put('coach', rec); };
const editCoach = (id, patch) => saveCoach({ ...coachById(id), ...patch });
const enrollmentsOf = id => Store.all('enrollment').filter(e => e.coachId === id);
const activeFor = id => enrollmentsOf(id).find(e => e.status === 'active');
const progress = c => ({ li_accepted: c.li_accepted, noEmail: !canEmail(c) });
// LinkedIn requests the athlete has sent that no coach has accepted yet.
const waiting = () => Store.all('enrollment').flatMap(e => { const coach = coachById(e.coachId), w = coach && !coach.gone && OU.linkedInStep(e, Store.get('cadence', e.cadenceId), progress(coach)); return w?.waiting ? [{ enr: e, coach, ...w }] : []; });
function tasks() {
  return Store.all('enrollment').flatMap(e => {
    const coach = coachById(e.coachId), cadence = Store.get('cadence', e.cadenceId); if (!coach || coach.gone) return [];
    return [OU.nextStep(e, cadence, progress(coach)), OU.linkedInStep(e, cadence, progress(coach))].filter(n => n && !n.waiting).map(n => ({ id: e.id + ':' + n.step.id, enr: e, coach, cadence, ...n }));
  }).sort((a, b) => a.due.localeCompare(b.due) || a.number - b.number || a.coach.school.localeCompare(b.coach.school));
}
function status(c, enrs = enrollmentsOf(c.id)) {
  if (c.gone) return ['gone', 'Left the school', 'late'];
  if (c.stage) return [c.stage, STAGES[c.stage], c.stage === 'closed' ? '' : 'win'];
  if (enrs.some(e => e.status === 'active')) return ['active', 'In a cadence', 'on'];
  if (enrs.some(e => e.done.some(d => !d.skipped))) return ['done', 'No reply yet', ''];
  return ['new', 'Not contacted', ''];
}
function message(t) {
  const v = OU.mergeValues(profile(), t.coach), s = OU.fill(t.step.subject, v), b = OU.fill(t.step.body, v), d = ui.drafts[t.id];
  const subject = d?.subject ?? s.text, body = d?.body ?? b.text;
  return { subject, body, missing: [...new Set([...(subject + body).matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map(m => m[1]))] };
}

const isFirst = t => t.step.type === 'email' && !t.step.reply;
function checks(t, m) {
  if (t.step.type === 'li_message') return OU.review({ body: m.body, limit: 50 });
  if (t.step.type !== 'email') return [];
  const key = s => String(s || '').toLowerCase().replace(/\W+/g, ' ').trim(), why = key(t.coach.why);
  const twin = why && isFirst(t) && allCoaches().find(c => c.school !== t.coach.school && key(c.why) === why);
  return OU.review({ ...m, first: isFirst(t), why: t.coach.why, school: t.coach.nick || OU.shortSchool(t.coach.school), alsoAt: twin && OU.shortSchool(twin.school) });
}

/* ---- Changing the data, always with an undo ---- */
function change(text, fn) { const undo = Store.change(fn); toast(text, undo); render(); }
function toast(text, undo) {
  clearTimeout(toastTimer); lastUndo = undo || null;
  $('#toast').innerHTML = `<div><span>${esc(text)}</span>${undo ? '<button data-act="undo">Undo</button>' : ''}</div>`;
  toastTimer = setTimeout(() => { $('#toast').innerHTML = ''; }, undo ? 9000 : 4000);
}
const edit = (kind, id, patch) => Store.put(kind, { ...Store.get(kind, id), ...patch });

/* ---- Screens ---- */
const view = () => VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'today';
const head = (title, text, actions = '') => `<header class="head"><div><h1>${title}</h1><p>${text}</p></div><div class="row">${actions}</div></header>`;
const hasDemo = () => ['profile', 'cadence', 'coach', 'enrollment'].some(k => Store.all(k).some(x => x.demo));

function render() {
  const v = view(), t = state === 'ready' ? tasks() : [], due = t.filter(x => x.due <= OU.today()).length;
  nav.innerHTML = `<div class="logo">OutreachU</div>${Object.entries(VIEWS).map(([k, n]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ''}>${n}${k === 'today' && due ? `<b aria-label="${due} due">${due}</b>` : ''}</a>`).join('')}<p id="saved"></p>`;
  saved();
  if (state !== 'ready') {
    main.innerHTML = `<div class="loading"><p>${state === 'loading' ? 'Opening your recruiting workspace…' : state === 'slow' ? "Your saved data hasn't loaded yet. Still trying." : "Your saved data can't be opened right now. Reload the page to try again. Nothing was changed."}</p></div>`;
    return;
  }
  const banner = Store.mode === 'cloud' ? '' : `<div class="note bad">${Store.mode === 'browser' ? 'Your work is being saved in this browser only.' : 'Your work can\'t be saved here and will be gone when you close this page.'} Open OutreachU while signed in to Claude to keep it in your account.</div>`;
  const demo = hasDemo() ? `<div class="note"><span>You are looking at sample data. The people and schools are made up.</span><button data-act="clear-demo" class="push">Remove sample data</button></div>` : '';
  const old = (v === 'today' || v === 'cadences') && cadences().some(c => oldSteps(c).length) ? '<div class="note"><span>The email templates have improved. Your cadences still have older wording. Emails you edited yourself won\'t change.</span><button data-act="new-wording" class="push">Use the new wording</button></div>' : '';
  main.innerHTML = banner + demo + old + { today: todayView, coaches: coachesView, cadences: cadencesView, profile: profileView, progress: progressView }[v](t);
  if (v === 'profile') { drawFilm(); document.fonts?.ready.then(drawFilm); }
}
function saved() { const p = $('#saved'); if (p) p.innerHTML = problem ? `${esc(problem)} <button data-act="retry">Try again</button>` : 'We turn recruiting into a system.'; }

function todayView(all) {
  const now = OU.today(), p = profile(), steps = [
    [p.name && p.position && p.grad_year, 'Fill in your profile', '#profile', 'Your emails are written from it.'],
    [Store.all('cadence').length, 'Choose a cadence', '#cadences', 'Start from a template and make it yours.'],
    [Store.all('enrollment').length, 'Pick your coaches', '#coaches', `${directory.length ? `${directory.filter(c => !c.gone).length.toLocaleString()} are already here. ` : ''}Tick the ones you want, then choose Add to cadence.`]];
  if (!Store.all('enrollment').length) return head('Start your recruiting system', 'Three short steps, then this page tells you who to contact each day.') +
    `<div class="empty"><ol class="log" style="width:100%;margin:0">${steps.map(([ok, t, h, d]) => `<li class="row"><div style="flex:1"><h3>${t}</h3><p>${d}</p></div>${ok ? '<span class="tag win">Done</span>' : `<a class="btn" href="${h}">${t}</a>`}</li>`).join('')}</ol>${p.name ? '' : '<div class="row"><button class="primary" data-act="demo">Look around with sample data</button><span class="soft">You can remove it in one click.</span></div>'}</div>`;
  const due = all.filter(t => t.due <= now), later = all.filter(t => t.due > now), cur = all.find(t => t.id === ui.task) || due[0];
  ui.task = cur?.id || null;
  const item = t => `<li><button data-act="task" data-id="${t.id}"${t === cur ? ' aria-current="true"' : ''}><strong>${esc(t.coach.coach_name || t.coach.school)}${t.due < now ? '<span class="tag late">Late</span>' : ''}</strong><span class="soft">${esc(t.coach.school)}</span><span class="soft">${TYPES[t.step.type]}, step ${t.number} of ${t.total}${t.due > now ? ` · ${nice(t.due)}` : ''}</span></button></li>`;
  return head(due.length ? `${plural(due.length, 'coach', 'coaches')} to contact today` : "You're done for today", due.length ? 'Read each message, make it sound like you, then send it from your own email.' : later.length ? `Next up is ${esc(later[0].coach.coach_name || later[0].coach.school)}, ${nice(later[0].due).toLowerCase()}.` : 'No follow-ups are waiting. Add more coaches to a cadence to keep going.', due.length ? '' : '<a class="btn primary" href="#coaches">Add coaches</a>') +
    left() + `<div class="today"><div class="lists">${due.length ? `<ul class="queue"><h2>Due now</h2>${due.map(item).join('')}</ul>` : ''}${later.length ? `<ul class="queue"><h2>Coming up</h2>${later.slice(0, 30).map(item).join('')}</ul>${later.length > 30 ? `<p class="soft">and ${later.length - 30} more later</p>` : ''}` : ''}${pending()}</div>${cur ? composer(cur) : ''}</div>`;
}
// Coaches in a running cadence whom the latest directory lists as having left.
function left() {
  return Store.all('enrollment').filter(e => e.status === 'active' && coachById(e.coachId)?.gone).map(e => { const c = coachById(e.coachId); return `<div class="note guess"><span><strong>${esc(c.coach_name || 'This coach')} is no longer listed at ${esc(c.school)}.</strong> Their messages are on hold.</span><button data-act="coach" data-id="${c.id}">Coach details</button><button data-act="unenroll" data-id="${e.id}">Take out of cadence</button></div>`; }).join('');
}
function composer(t) {
  const m = message(t), c = t.coach, mail = t.step.type === 'email', call = c.nick || OU.shortSchool(c.school), web = q => `https://www.google.com/search?q=${encodeURIComponent(`${c.school} ${c.sport || 'football'} ${q}`)}`, pos = profile().position?.toLowerCase() || 'player';
  return `<section class="composer" aria-label="Next message">
  <div class="row"><div><h2>${esc(c.coach_name || c.school)}</h2><p class="soft">${esc([c.title, c.school, c.division].filter(Boolean).join(' · '))}</p></div><button class="quiet push" data-act="coach" data-id="${c.id}">Coach details</button></div>
  <div class="row"><div class="dots" aria-hidden="true">${Array.from({ length: t.total }, (_, i) => `<i class="${i < t.number - 1 ? 'done' : i === t.number - 1 ? 'now' : ''}"></i>`).join('')}</div><span class="soft">${TYPES[t.step.type]}${t.step.type === 'li_message' ? '' : ` on day ${t.step.day}`} of ${esc(t.cadence.name)}</span></div>
  ${isFirst(t) ? `<div class="reason"><label>What did you see at ${esc(call)}? One sentence that is only true there<input id="why" data-in="why" data-id="${c.id}" value="${esc(c.why)}" placeholder="Example: I saw you are losing a ${esc(pos)} to the portal."></label>
  <p class="soft">Look it up first: <a href="${esc(web('roster ' + pos))}" target="_blank" rel="noopener">who plays your position</a>, <a href="${esc(web('transfer portal ' + pos))}" target="_blank" rel="noopener">who is leaving</a>, <a href="${esc(web('camp dates'))}" target="_blank" rel="noopener">camp dates</a>. Only write what you checked.</p></div>` : ''}
  ${mail && !t.step.reply ? `<label>Subject<input id="subject" data-in="subject" value="${esc(m.subject)}"></label>` : mail ? '' : `<h3>${esc(m.subject || TYPES[t.step.type])}</h3>`}
  <label>${mail || t.step.type === 'li_message' ? 'Message' : t.step.type === 'call' ? 'What to say' : 'What to do'}<textarea id="body" data-in="body"${mail ? '' : ' style="min-height:130px"'}>${esc(m.body)}</textarea></label>
  <div id="ready">${ready(t, m)}</div></section>`;
}
function pending() {
  const w = waiting(); if (!w.length) return '';
  return `<h2>Waiting on LinkedIn</h2><p class="soft">Check your LinkedIn for new connections. The message comes up here as soon as a coach accepts.</p><ul class="log">${w.map(x => `<li><strong>${esc(x.coach.coach_name || x.coach.school)}</strong><br><span class="soft">${esc(x.coach.school)}, request sent ${nice(x.since).toLowerCase()}</span><div class="row"><button data-act="accepted" data-id="${x.coach.id}">They accepted</button><button class="quiet" data-act="no-accept" data-id="${x.enr.id}">Stop waiting</button></div></li>`).join('')}</ul>`;
}
const linkedInUrl = c => /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(c.linkedin || '') ? c.linkedin : `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent([c.coach_name, OU.shortSchool(c.school)].filter(Boolean).join(' '))}`;
function reviewBox(found, n) {
  const list = (level, title) => { const x = found.filter(f => f.level === level); return x.length ? `<div class="review ${level}"><h3>${title}</h3><ul>${x.map(f => `<li>${esc(f.text)}</li>`).join('')}</ul></div>` : ''; };
  return list('stop', 'Fix before you send') + list('fix', 'Could be stronger') || (n ? `<p class="soft">${n} words. Nothing to fix.</p>` : '');
}
function ready(t, m = message(t)) {
  const mail = t.step.type === 'email', li = /^li_/.test(t.step.type), c = t.coach, found = checks(t, m), stops = found.filter(x => x.level === 'stop'), off = (mail && (m.missing.length || stops.length || !canEmail(c))) || (li && (m.missing.length || stops.length)) ? ' off" aria-disabled="true" tabindex="-1' : '';
  const names = m.missing.filter(k => k !== 'why_school' || !isFirst(t)).map(k => OU.FIELDS[k] || k), fixProfile = m.missing.some(k => !/^(coach|school|why)/.test(k));
  const href = t.step.reply ? `https://mail.google.com/mail/u/0/#search/${encodeURIComponent('to:' + c.email)}` : `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(c.email || '')}&su=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
  return `<div class="stackv">${mail && !c.email ? `<p class="warn">There is no email address for this coach. Add one in Coach details.</p>` : ''}
  ${!mail || !c.email ? '' : c.email_status === 'guessed' ? `<div class="note guess"><span><strong>This email is a guess.</strong> ${esc(c.email)} isn't posted on the school's website, so it may not reach anyone. ${basis(c)}If it comes back as undeliverable, tell us here.</span><button data-act="bounced">It bounced</button></div>` : c.email_status === 'shared' ? `<div class="note"><span><strong>This goes to a shared office inbox.</strong> ${esc(c.email)} is read by the whole program, so keep the coach's name in the message. ${basis(c)}</span></div>` : c.email_status === 'bounced' ? '<p class="warn">This address bounced. Add a working one in Coach details.</p>' : ''}
  ${names.length ? `<p class="warn">Still blank: ${esc(names.join(', '))}. ${fixProfile ? 'Fill it in on your <a href="#profile">profile</a>, or edit' : 'Fill it in, or edit'} the message.</p>` : ''}
  ${reviewBox(found, m.missing.length || !(mail || t.step.type === 'li_message') ? 0 : OU.words(m.body))}
  ${mail && t.step.reply ? '<p class="soft">This is a follow-up. Copy it, open your last email to this coach and reply there, so the coach sees one conversation.</p>' : ''}
  ${mail && /\battached\b/i.test(m.body) ? '<div class="note"><span><strong>This email says your one-pager is attached.</strong> Download it, then attach it in Gmail before you send.</span><button data-act="one-pager">Download the PDF</button></div>' : ''}
  <div class="row">${mail ? (t.step.reply ? `<button data-act="copy">Copy message</button><a class="btn${off}" href="${esc(href)}" target="_blank" rel="noopener">Find the thread in Gmail</a>` : `<a class="btn${off}" href="${esc(href)}" target="_blank" rel="noopener">Open in Gmail</a><button data-act="copy">Copy</button>`) : ''}
  ${li ? `<a class="btn" href="${esc(linkedInUrl(c))}" target="_blank" rel="noopener">${c.linkedin ? 'Open their LinkedIn' : 'Find them on LinkedIn'}</a>${t.step.type === 'li_message' ? '<button data-act="copy">Copy message</button>' : ''}` : ''}
  ${t.step.type === 'call' && c.phone ? `<a class="btn" href="tel:${esc(c.phone)}">${esc(c.phone)}</a>` : ''}
  <button class="primary" data-act="sent"${off ? ' disabled' : ''}>${mail || li ? 'I sent it' : 'Done'}</button></div>
  <div class="row"><button class="quiet" data-act="replied">Coach replied</button><button class="quiet" data-act="later">Do it tomorrow</button><button class="quiet" data-act="skip">Skip this step</button></div></div>`;
}

const EMAIL_FILTER = { sure: 'Posted or confirmed', shared: 'Shared office', guessed: 'Guesses', bounced: 'Bounced', none: 'No email' };
const emailKind = c => !c.email ? 'none' : ['shared', 'guessed', 'bounced'].includes(c.email_status) ? c.email_status : 'sure';
const FILTERS = { division: 'All divisions', conference: 'All conferences', state: 'All states', sport: 'All sports' };
function filtered() {
  const f = ui.f, q = (f.q || '').toLowerCase().trim(), by = {};
  Store.all('enrollment').forEach(e => (by[e.coachId] ??= []).push(e));
  return allCoaches().filter(c => Object.keys(FILTERS).every(k => !f[k] || c[k] === f[k])
    && (!f.role || (f.role === 'st' ? OU.isSpecialTeams(c) : f.role === 'hc' ? /head coach/i.test(c.title) && !/(assistant|associate) head/i.test(c.title) : /recruit|personnel/i.test(c.title)))
    && (!f.email || emailKind(c) === f.email)
    && (!q || [c.coach_name, c.school, c.title, c.email, c.conference].join(' ').toLowerCase().includes(q)))
    .map(c => ({ c, s: status(c, by[c.id] || []) })).filter(x => !f.status || x.s[0] === f.status)
    .sort((a, b) => a.c.school.localeCompare(b.c.school) || (a.c.coach_name || '').localeCompare(b.c.coach_name || ''));
}
function coachesView() {
  const all = allCoaches(), f = ui.f, fresh = directory.reduce((a, c) => c.collected_on > a ? c.collected_on : a, ''), buttons = `<button class="quiet" data-act="import">Import your own list</button><button data-act="new-coach">Add a coach</button>`;
  if (!all.length) return head('Coaches', 'Everyone you might contact, in one list.') + `<div class="empty"><h2>The coach directory didn't load</h2><p>Reload the page to try again. You can also import a spreadsheet saved as CSV, or add coaches one at a time from a school's athletics staff page. Importing the same list again updates it and never creates doubles.</p><div class="row">${buttons}</div></div>`;
  return head('Coaches', `${plural(all.length, 'coach', 'coaches')} at ${plural(new Set(all.map(c => c.school)).size, 'school')}. Tick the ones you want to contact, then add them to a cadence.${fresh ? ` Directory last updated ${new Date(fresh + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}.` : ''}`, buttons) +
  `<div class="filters"><input id="q" type="search" data-in="q" aria-label="Search coaches" placeholder="Search name, school or title" value="${esc(f.q)}">
  <select id="f-role" data-filter="role" aria-label="Role">${opt('', 'All roles', f.role)}${opt('st', 'Special teams', f.role)}${opt('hc', 'Head coaches', f.role)}${opt('rc', 'Recruiting staff', f.role)}</select>
  ${Object.entries(FILTERS).map(([k, all0]) => { const vals = [...new Set(all.map(c => c[k]).filter(Boolean))].sort(); return vals.length > 1 ? `<select id="f-${k}" data-filter="${k}" aria-label="${k}">${opt('', all0, f[k])}${vals.map(v => opt(v, v, f[k])).join('')}</select>` : ''; }).join('')}
  <select id="f-email" data-filter="email" aria-label="Email type">${opt('', 'Any email', f.email)}${Object.entries(EMAIL_FILTER).map(([k, v]) => opt(k, v, f.email)).join('')}</select>
  <select id="f-status" data-filter="status" aria-label="Status">${opt('', 'Any status', f.status)}${Object.entries({ new: 'Not contacted', active: 'In a cadence', done: 'No reply yet', ...STAGES, gone: 'Left the school' }).map(([k, v]) => opt(k, v, f.status)).join('')}</select></div><div id="rows">${rows()}</div>`;
}
function rows() {
  const list = filtered(), shown = list.slice(0, ui.page * PAGE), picked = new Set(ui.picked), every = list.length && list.every(x => picked.has(x.c.id));
  return `<div class="bar"><label class="check"><input type="checkbox" id="all" data-act-change="all"${every ? ' checked' : ''}> ${picked.size ? `${picked.size} selected` : `Select all ${list.length}`}</label>${picked.size ? `<button class="primary" data-act="enroll">Add to cadence</button><button class="quiet" data-act="unpick">Clear</button>${ui.picked.every(id => !coachById(id)?.listed) ? '<button class="quiet danger" data-act="delete-coaches">Delete</button>' : ''}` : ''}<button class="quiet push" data-act="export">Export list</button></div>
  ${shown.map(({ c, s }) => `<div class="coach"><input type="checkbox" data-pick="${c.id}" aria-label="Select ${esc(c.coach_name || c.school)}"${picked.has(c.id) ? ' checked' : ''}><div><button class="open" data-act="coach" data-id="${c.id}">${esc(c.coach_name || 'Name unknown')}</button><small>${esc(c.title)}</small></div><div>${esc(c.school)}<small>${esc([c.division, c.conference, c.state].filter(Boolean).join(' · '))}</small></div><div class="soft">${c.email ? `${esc(c.email)} ${emailTag(c)}` : 'No email yet'}</div><div class="tagcell"><span class="tag ${s[2]}">${s[1]}</span></div></div>`).join('') || '<p class="loading">No coaches match. Clear a filter or try another search.</p>'}
  ${list.length > shown.length ? `<p class="row" style="padding:16px 0"><button data-act="more">Show ${Math.min(PAGE, list.length - shown.length)} more</button><span class="soft">Showing ${shown.length} of ${list.length}</span></p>` : ''}`;
}

function cadencesView() {
  const list = cadences(), cur = Store.get('cadence', ui.cadence) || list[0]; ui.cadence = cur?.id || null;
  const temps = `<h2>Templates</h2><div class="pick">${TEMPLATES.map((t, i) => `<button data-act="use-template" data-i="${i}"><span>${t.name}<br><small>${t.steps.length} steps, ${Math.max(...t.steps.map(s => s.day))} days</small></span><span class="soft">Use</span></button>`).join('')}</div>`;
  if (!cur) return head('Cadences', 'A cadence is the set of emails, calls and follow-ups each coach gets, and the days they happen.', '<button data-act="new-cadence">Start from blank</button>') + `<div class="two">${TEMPLATES.map((t, i) => `<div class="empty" style="padding:24px"><h2>${t.name}</h2><p>${t.about}</p><div class="dots">${t.steps.map(() => '<i class="done"></i>').join('')}</div><button class="primary" data-act="use-template" data-i="${i}">Use this template</button></div>`).join('')}</div>`;
  const active = Store.all('enrollment').filter(e => e.cadenceId === cur.id && e.status === 'active').length;
  return head('Cadences', 'Plan every touch once. OutreachU reminds you when each one is due.', '<button class="primary" data-act="new-cadence">New cadence</button>') +
  `<div class="build"><aside><h2>Your cadences</h2><div class="pick">${list.map(c => `<button data-act="cadence" data-id="${c.id}"${c === cur ? ' aria-current="true"' : ''}><span>${esc(c.name)}<br><small>${plural(c.steps.length, 'step')}</small></span></button>`).join('')}</div>${temps}</aside>
  <section><div class="row"><input class="title" style="flex:1 1 240px" id="cad-name" data-cad="name" aria-label="Cadence name" value="${esc(cur.name)}"><button class="quiet" data-act="copy-cadence">Duplicate</button><button class="quiet danger" data-act="delete-cadence">Delete</button></div>
  <p class="soft">${active ? `${plural(active, 'coach', 'coaches')} in this cadence now. Changes apply to their next steps.` : 'No coaches in this cadence yet.'}</p>
  <div id="lane">${lane(cur)}</div>${OU.sortSteps(cur.steps).map((s, i) => stepCard(s, i)).join('')}
  <div class="row"><button data-act="add-step" data-type="email">Add an email</button><button data-act="add-linkedin">Add LinkedIn</button><button data-act="add-step" data-type="call">Add a call</button><button data-act="add-step" data-type="social">Add a social step</button><button data-act="add-step" data-type="task">Add a task</button></div></section></div>`;
}
function lane(c) {
  const order = OU.sortSteps(c.steps), steps = order.filter(s => s.type !== 'li_message'), end = Math.max(7, ...steps.map(s => s.day)), x = d => (d - 1) / Math.max(1, end - 1) * 100, tick = end > 60 ? 7 : 1; let prev = -99;
  return `<div class="lane"><div class="in"><div class="rail"></div>${Array.from({ length: Math.ceil(end / tick) }, (_, i) => i * tick + 1).map(d => `<i class="${(d - 1) % 7 ? '' : 'w'}" style="left:${x(d)}%"></i>`).join('')}${steps.map((s, i) => { const lab = x(s.day) - prev > 9; if (lab) prev = x(s.day); return `${lab ? `<span style="left:${x(s.day)}%">Day ${s.day}</span>` : ''}<button data-act="step" data-id="${s.id}" class="${ui.step === s.id ? 'sel' : ''}" style="left:${x(s.day)}%" aria-label="Step ${order.indexOf(s) + 1}, ${TYPES[s.type]}, day ${s.day}">${letter(s.type)}</button>`; }).join('')}</div></div>`;
}
const stepReview = s => s.type === 'li_message' ? reviewBox(OU.review({ body: s.body, limit: 50 }), 0) : reviewBox(OU.review({ subject: s.subject, body: s.body, first: !s.reply, template: true }), 0);
function stepCard(s, i) {
  const mail = s.type === 'email';
  return `<article class="step${ui.step === s.id ? ' sel' : ''}" id="step-${s.id}">${s.type === 'li_message' ? '<p class="soft">Comes up when the coach accepts</p>' : `<label>Day<input id="day-${s.id}" type="number" min="1" max="365" data-step="day" data-id="${s.id}" value="${s.day}"></label>`}<div class="stackv"><div class="top"><label>Step ${i + 1}<select id="type-${s.id}" data-step="type" data-id="${s.id}">${Object.entries(TYPES).map(([k, v]) => opt(k, v, s.type)).join('')}</select></label>${mail && s.reply ? '<span class="soft" style="align-self:center">Sent as a reply to your last email</span>' : `<label>${mail ? 'Subject' : 'Title'}<input id="subj-${s.id}" data-step="subject" data-id="${s.id}" value="${esc(s.subject)}"></label>`}<button class="quiet danger" data-act="delete-step" data-id="${s.id}">Remove</button></div>
  ${mail || s.type === 'li_message' ? `<div id="rev-${s.id}">${stepReview(s)}</div>` : ''}
  ${mail && i ? `<label class="check"><input type="checkbox" data-step="reply" data-id="${s.id}"${s.reply ? ' checked' : ''}> Send as a reply in the same conversation</label>` : ''}
  <label>${mail || s.type === 'li_message' ? 'Message' : 'Notes for yourself'}<textarea id="body-${s.id}" data-step="body" data-id="${s.id}">${esc(s.body)}</textarea></label>
  <details><summary>Insert a personal detail</summary><div class="chips" style="margin-top:8px">${Object.entries(OU.FIELDS).map(([k, v]) => `<button data-act="insert" data-id="${s.id}" data-key="${k}">${v}</button>`).join('')}</div></details>
  <div><button class="quiet" data-act="preview" data-id="${s.id}">Preview with a coach</button></div></div></article>`;
}

const PF = [['Who you are', [['name', 'Full name'], ['sport', 'Sport'], ['position', 'Position'], ['grad_year', 'Graduation year'], ['high_school', 'High school'], ['hometown', 'Hometown and state']]], ['Size and school', [['height', 'Height'], ['weight', 'Weight'], ['gpa', 'GPA'], ['test_score', 'SAT or ACT, if you have one']]], ['Contact', [['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['hs_coach', 'High school coach and contact']]]];
function profileView() {
  const p = profile(), pairs = (k, a, b) => (p[k] || []).map((m, i) => `<div class="pair"><input id="${k}-l-${i}" aria-label="${a}" placeholder="${a}" data-list="${k}" data-i="${i}" data-k="label" value="${esc(m.label)}"><input id="${k}-v-${i}" aria-label="${b}" placeholder="${b}" data-list="${k}" data-i="${i}" data-k="${k === 'films' ? 'url' : 'value'}" value="${esc(m.value ?? m.url)}"><button data-act="del-pair" data-list="${k}" data-i="${i}" aria-label="Remove">×</button></div>`).join('');
  return head('Your profile', 'Enter this once. It fills in your emails and makes the card coaches can read.', '<button data-act="copy-profile">Copy as text</button>') +
  `<div class="prof"><div>${PF.map(([t, fs]) => `<fieldset><legend>${t}</legend><div class="two">${fs.map(([k, l, type]) => `<label>${l}<input id="p-${k}" data-prof="${k}" type="${type || 'text'}" autocomplete="off" value="${esc(p[k])}"></label>`).join('')}</div></fieldset>`).join('')}
  <fieldset><legend>Your pitch</legend><p class="soft">These two lines go in every first email. Short and true beats impressive.</p><label>Best proof, in a few words. It goes in your subject line after your class year and position<input id="p-proof" data-prof="proof" autocomplete="off" placeholder="Example: ${esc(positionHints(p.position).proof)}" value="${esc(p.proof)}"></label><label>Your season in one sentence, with one or two numbers<input id="p-season_line" data-prof="season_line" autocomplete="off" placeholder="Example: ${esc(positionHints(p.position).season)}" value="${esc(p.season_line)}"></label></fieldset>
  <fieldset><legend>Numbers and stats</legend><p class="soft">These show on your card.</p>${pairs('metrics', 'What it measures', 'Your number')}<div class="row"><button data-act="add-pair" data-list="metrics">Add a number</button>${p.position && !(p.metrics || []).length ? '<button class="quiet" data-act="suggest">Add the usual ones for my position</button>' : ''}</div></fieldset>
  <fieldset><legend>Film</legend>${pairs('films', 'Title', 'https:// link')}<div class="row"><button data-act="add-pair" data-list="films">Add a film link</button></div></fieldset>
  <fieldset><legend>About you</legend><label>Short bio<textarea id="p-bio" data-prof="bio" style="min-height:120px">${esc(p.bio)}</textarea></label></fieldset></div>
  <div class="stackv side"><section class="card" id="card" aria-label="What a coach sees">${card(p)}</section>
  <section class="tool"><h2>Your one-pager</h2><p class="soft">Everything a coach looks for on one page, as a PDF. Attach it to your first email to each coach.</p><div id="gaps">${gaps(p)}</div><div><button class="primary" data-act="one-pager">Download the PDF</button></div></section>
  <section class="tool"><h2>Your email signature</h2><div id="signature" class="sig">${signature(p)}</div><div><button data-act="copy-signature">Copy signature</button></div>
  <h3>Film picture</h3><p class="soft">A picture coaches can click to watch your film, with nothing to attach. Add a still from your film, or use it as it is.</p>
  <canvas id="film-pic" width="640" height="360" role="img" aria-label="Your film picture with a play button"></canvas>
  <div class="row"><label class="btn">Choose a still<input type="file" id="still" accept="image/*" class="hide"></label><button data-act="film-picture"${OU.filmLink(p) ? '' : ' disabled'}>Download the picture</button></div>${OU.filmLink(p) ? '' : '<p class="soft">Add your film link first, so the picture has somewhere to go.</p>'}
  <details><summary>How to add it to Gmail</summary><ol><li>On a computer, open Gmail, click the gear, then See all settings.</li><li>On the General tab, scroll to Signature and click Create new.</li><li>Paste your signature in.</li><li>For the picture, click Insert image under the box, then Upload, and choose the picture you downloaded. Click it to pick Small or Medium.</li><li>With the picture selected, click the link button and paste your film link${OU.filmLink(p) ? `: <span class="copyable">${esc(OU.filmLink(p))}</span>` : ''}.</li><li>Choose the signature for new emails, then click Save Changes at the bottom.</li><li>Send yourself a test and click the picture.</li></ol><p class="soft">Keep the Watch my film text link too. Some email apps hide pictures until the reader allows them.</p></details>
  <label class="check"><input type="checkbox" id="sig-on" data-sig${p.sig_on ? ' checked' : ''}> It's in my Gmail now</label><p class="soft">Until you tick this, OutreachU adds these lines to the end of your first emails.</p></section></div></div>`;
}
function gaps(p) {
  const miss = [['name', 'name'], ['grad_year', 'class year'], ['position', 'position'], ['height', 'height'], ['weight', 'weight'], ['gpa', 'GPA'], ['phone', 'phone'], ['email', 'email']].filter(([k]) => !p[k]).map(x => x[1]);
  if (!(p.metrics || []).some(m => m.label && m.value)) miss.push('key numbers'); if (!(p.films || []).some(f => f.url)) miss.push('film link');
  return miss.length ? `<p class="warn">Still missing: ${esc(miss.join(', '))}.</p>` : '';
}
// Email-safe markup: plain tags and inline styles survive a paste into Gmail.
function signature(p) {
  const l = OU.signatureLines(p), film = (p.films || []).find(f => link(f.url)); if (!l.length) return '<span class="soft">Add your name to see your signature.</span>';
  return l.map((x, i) => i === 0 ? `<b>${esc(x)}</b>` : x.startsWith('Film: ') && film ? `<a href="${esc(film.url)}">Watch my film</a>` : esc(x)).join('<br>');
}
// A 16:9 picture with a play button. The still never leaves this device and isn't saved.
let still = null;
function drawFilm() {
  const cv = $('#film-pic'); if (!cv) return; const x = cv.getContext('2d'), W = cv.width, H = cv.height, p = profile();
  x.fillStyle = '#1d35c9'; x.fillRect(0, 0, W, H);
  if (still) { const k = Math.max(W / still.width, H / still.height); x.drawImage(still, (W - still.width * k) / 2, (H - still.height * k) / 2, still.width * k, still.height * k); }
  else { x.fillStyle = '#ffffff40'; for (let i = 1; i < 32; i++) { const h = i % 5 ? 12 : 26; x.fillRect(i * 20, 0, 2, h); x.fillRect(i * 20, H - 96 - h, 2, h); } }
  x.fillStyle = still ? '#14172bd9' : '#14172b'; x.fillRect(0, H - 96, W, 96);
  const cy = (H - 96) / 2; x.fillStyle = '#e5391a'; x.beginPath(); x.arc(W / 2, cy, 54, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(W / 2 - 17, cy - 27); x.lineTo(W / 2 + 31, cy); x.lineTo(W / 2 - 17, cy + 27); x.fill();
  const text = (t, y, w, size) => { do x.font = `${w} ${size}px Archivo, Arial, sans-serif`; while (x.measureText(t).width > W - 48 && --size > 12); x.fillText(t, 24, y); };
  text(p.name ? `Watch ${p.name}'s film` : 'Watch my film', H - 52, 800, 32); text([[p.grad_year, p.position].filter(Boolean).join(' '), p.proof].filter(Boolean).join(', '), H - 20, 500, 21);
}
function drawProfile(p) { drawFilm(); if ($('#card')) { $('#card').innerHTML = card(p); $('#gaps').innerHTML = gaps(p); $('#signature').innerHTML = signature(p); } }
function card(p) {
  const stats = [...(p.metrics || []).filter(m => m.label && m.value).map(m => [m.label, m.value]), ['Height', p.height], ['Weight', p.weight], ['GPA', p.gpa]].filter(x => x[1]);
  return `<h2>${esc(p.name || 'Your name')}</h2><p>${esc([p.position, p.grad_year && 'Class of ' + p.grad_year].filter(Boolean).join(', ') || 'Position and class year')}</p><p>${esc([p.high_school, p.hometown].filter(Boolean).join(' · '))}</p>${stats.length ? `<dl>${stats.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>` : ''}<p>${esc(p.bio)}</p>${(p.films || []).filter(f => f.url).map(f => `<p>${link(f.url) ? `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.label || 'Film')}</a>` : `${esc(f.label || 'Film')}: the link should start with https://`}</p>`).join('')}<p>${esc([p.email, p.phone].filter(Boolean).join(' · '))}</p>`;
}

function events() {
  const out = [];
  Store.all('enrollment').forEach(e => { const c = coachById(e.coachId); if (c) e.done.forEach(d => { if (!d.skipped) out.push({ on: d.on, at: d.at || 0, c, text: { email: 'Email sent', call: 'Call made', li_connect: 'LinkedIn request sent', li_message: 'LinkedIn message sent', social: 'Social step done', task: 'Task done' }[d.type], d }); }); });
  allCoaches().forEach(c => (c.log || []).forEach(l => out.push({ on: l.on, at: l.at || 0, c, text: l.text })));
  return out.sort((a, b) => b.on.localeCompare(a.on) || b.at - a.at);
}
function progressView() {
  const by = {}; Store.all('enrollment').forEach(e => (by[e.coachId] ??= []).push(e));
  const all = allCoaches().filter(c => by[c.id] || c.stage || c.gone), touched = new Set(Store.all('enrollment').filter(e => e.done.some(d => !d.skipped)).map(e => e.coachId)), st = {};
  all.forEach(c => { const k = status(c, by[c.id] || [])[0]; st[k] = (st[k] || 0) + 1; });
  const heard = all.filter(c => c.stage && (c.stage !== 'closed' || c.replied)).length, contacted = all.filter(c => touched.has(c.id) || c.stage).length, max = Math.max(1, ...Object.values(st)), log = events();
  return head('Progress', 'Where every coach stands. A useful page to go through with a parent each week.') +
  `<div class="nums"><div><b>${contacted}</b>coaches contacted</div><div><b>${heard}</b>have replied</div><div><b>${contacted ? Math.round(heard / contacted * 100) + '%' : '0%'}</b>reply rate</div><div><b>${(st.visit || 0) + (st.offer || 0)}</b>camps, visits and offers</div></div>
  <div class="half"><section><h2>Coaches by stage</h2>${Object.entries({ active: 'In a cadence', done: 'No reply yet', ...STAGES, gone: 'Left the school' }).map(([k, v]) => `<div class="stage"><span>${v}</span><div><i style="width:${(st[k] || 0) / max * 100}%"></i></div><b>${st[k] || 0}</b></div>`).join('')}</section>
  <section><h2>Recent activity</h2><ul class="log">${log.slice(0, 15).map(e => `<li><strong>${esc(e.text)}</strong> · ${esc(e.c.coach_name || '')}, ${esc(e.c.school)}<br><small>${nice(e.on)}</small></li>`).join('') || '<li class="soft">Messages you send and replies you log will show here.</li>'}</ul></section></div>`;
}

/* ---- Dialogs ---- */
const top = (t, sub = '') => `<div class="row"><div style="flex:1"><h2>${t}</h2>${sub ? `<p class="soft">${sub}</p>` : ''}</div><button type="button" class="quiet" data-act="close">Close</button></div>`;
function open(name, arg, values) {
  const html = DIALOGS[name](arg); if (!html) return;
  ui.form = { name, arg }; dialog.innerHTML = html; if (!dialog.open) dialog.showModal();
  if (values) for (const [k, v] of Object.entries(values)) { const el = dialog.querySelector(`[name="${k}"]`); if (el) el.value = v; }
}
const CF = [['coach_name', 'Coach name'], ['title', 'Title'], ['school', 'School'], ['nick', 'What you call the school, like UCF'], ['email', 'Email'], ['phone', 'Phone'], ['linkedin', 'LinkedIn page'], ['sport', 'Sport'], ['division', 'Division'], ['conference', 'Conference'], ['state', 'State'], ['source_url', 'Web page this came from']];
const coachForm = c => `<div class="two">${CF.map(([k, l]) => `<label>${l}<input name="${k}" value="${esc(c[k])}"${k === 'school' ? ' required' : ''}></label>`).join('')}<label>How sure is the email?<select name="email_status">${opt('', 'Added by hand', c.email_status)}${Object.entries(EMAIL).map(([k, v]) => opt(k, v, c.email_status)).join('')}</select></label></div>${c.email_note ? `<p class="soft">${basis(c)}</p>` : ''}<label>What did you see at this school? One sentence for your emails<input name="why" value="${esc(c.why)}"></label><p class="warn" id="form-error"></p>`;
const DIALOGS = {
  coach(id) {
    const c = id ? coachById(id) : { sport: profile().sport || 'Football' }; if (!c) return '';
    if (!id) return `<form data-form="coach">${top('Add a coach')}${coachForm(c)}<div class="row"><button class="primary">Add coach</button></div></form>`;
    const a = activeFor(id), cad = a && Store.get('cadence', a.cadenceId), log = events().filter(e => e.c.id === id);
    return `<form data-form="coach">${top(esc(c.coach_name || c.school), esc([c.title, c.school].filter(Boolean).join(' · ')))}
    <div class="two"><label>Stage<select name="stage">${opt('', a ? 'In a cadence' : 'No reply yet', c.stage)}${Object.entries(STAGES).map(([k, v]) => opt(k, v, c.stage)).join('')}</select></label><label>Add a note<input name="note" placeholder="What did the coach say?"></label></div>
    ${a ? `<p class="row"><span>In ${esc(cad?.name)}</span><button type="button" class="quiet danger" data-act="unenroll" data-id="${a.id}">Take out of cadence</button></p>` : ''}
    ${coachForm(c)}${c.source_url ? `<p class="soft">${link(c.source_url) ? `<a href="${esc(c.source_url)}" target="_blank" rel="noopener">See the source page</a>` : ''}${c.gone ? ' No longer listed at this school.' : ''}${c.collected_on ? ` Last checked ${esc(c.collected_on)}` : ''}</p>` : ''}
    <div class="row"><button class="primary">Save</button></div><h3>History</h3><ul class="log">${log.map(e => `<li><strong>${esc(e.text)}</strong> <small>${nice(e.on)}</small>${e.d?.body ? `<details><summary>${esc(e.d.subject || 'Read it')}</summary><p class="pre soft">${esc(e.d.body)}</p></details>` : ''}</li>`).join('') || '<li class="soft">Nothing yet.</li>'}</ul></form>`;
  },
  import: () => `<div class="body">${top('Import a coach list', 'Use a CSV file with a column for school, and one for coach_name or email.')}<label>Choose a CSV file<input type="file" id="file" accept=".csv,.tsv,.txt,text/csv"></label><label>Or paste the rows here<textarea id="paste" name="paste" rows="5"></textarea></label><div><button data-act="check-paste">Check pasted rows</button></div><div id="plan"></div></div>`,
  enroll(chosen) {
    const list = cadences(); if (!list.length) return `<div class="body">${top('Choose a cadence first', 'Pick a template or build your own, then come back and add these coaches.')}<div><a class="btn primary" href="#cadences" data-act="close">Go to cadences</a></div></div>`;
    const cad = Store.get('cadence', chosen) || Store.get('cadence', ui.cadence) || list[0], ok = eligible(cad.id), li = OU.usesLinkedIn(cad), noMail = ok.filter(c => !canEmail(c)).length, skip = ui.picked.length - ok.length, guesses = ok.filter(c => c.email_status === 'guessed').length;
    return `<form data-form="enroll">${top(`Add ${plural(ok.length, 'coach', 'coaches')} to a cadence`)}
    ${skip ? `<p class="note">${plural(skip, 'coach', 'coaches')} will be left out because they ${li ? '' : 'have no working email, '}are already in a cadence, have replied, have left the school, or share an address with someone already being contacted.</p>` : ''}
    ${guesses ? `<div class="note guess"><span><strong>${guesses === 1 ? '1 of these emails is a guess' : `${guesses} of these emails are guesses`}</strong> and may not reach anyone. Too many bounced emails can also push your other messages into spam.</span><label class="check"><input type="checkbox" name="guesses" checked> Include the guesses</label></div>` : ''}
    ${noMail ? `<p class="soft">${plural(noMail, 'coach has', 'coaches have')} no working email, so they get the LinkedIn, call and social steps only.</p>` : ''}
    <label>Cadence<select name="cadence" id="enroll-cadence">${list.map(c => opt(c.id, `${c.name} (${plural(c.steps.length, 'step')})`, cad.id)).join('')}</select></label>
    <div class="two"><label>First day<input type="date" name="start" min="${OU.today()}" value="${OU.today()}" required></label><label>New coaches each day, at most<input type="number" name="per" min="1" max="50" value="5" required></label></div>
    <p class="soft">Coaches can tell a mass email. A small number each day leaves you time to make each one personal.</p><div><button class="primary"${ok.length ? '' : ' disabled'}>Add to cadence</button></div></form>`;
  },
  preview(id) {
    const s = Store.get('cadence', ui.cadence)?.steps.find(x => x.id === id), c = allCoaches().find(x => x.why) || allCoaches()[0]; if (!s) return '';
    const v = OU.mergeValues(profile(), c), show = t => esc(OU.fill(t, v).text).replace(/\{\{(\w+)\}\}/g, (_, k) => `<mark>${esc(OU.FIELDS[k] || k)}</mark>`);
    return `<div class="body">${top('Preview', c ? `As it would read for ${esc(c.coach_name || c.school)}` : 'Add a coach to see their details filled in')}${s.subject ? `<h3>${show(s.subject)}</h3>` : ''}<p class="pre">${show(s.body)}</p></div>`;
  }
};
function eligible(cadenceId) {
  const li = OU.usesLinkedIn(Store.get('cadence', cadenceId));
  const live = new Set(Store.all('enrollment').filter(e => e.status === 'active').map(e => e.coachId)), used = new Set();
  live.forEach(id => { const e = coachById(id)?.email; if (e) used.add(e.toLowerCase()); });
  return ui.picked.map(id => coachById(id)).filter(c => { const e = c?.email?.toLowerCase(); if (!c || c.gone || live.has(c.id) || c.stage || !(canEmail(c) || (li && c.coach_name))) return false; if (canEmail(c)) { if (used.has(e)) return false; used.add(e); } return true; });
}
function showPlan(text) {
  plan = OU.planImport(text, allCoaches(), uid);
  $('#plan').innerHTML = plan.error ? `<p class="warn">${esc(plan.error)}</p>` : `<div class="stackv"><h3>${plural(plan.add.length, 'new coach', 'new coaches')}, ${plan.update.length} to update, ${plan.same} already up to date</h3>${plan.noEmail ? `<p class="soft">${plural(plan.noEmail, 'coach has', 'coaches have')} no email address. They are kept in your list, but can't join a cadence until you add one.</p>` : ''}${plan.guessed ? `<p class="note guess">${plural(plan.guessed, 'email is a guess', 'emails are guesses')} and may not reach anyone. They are marked in your list.</p>` : ''}${plan.shared ? `<p class="soft">${plural(plan.shared, 'coach uses', 'coaches use')} a shared office address.</p>` : ''}${plan.skipped.length ? `<details><summary>${plural(plan.skipped.length, 'row')} to check</summary><ul>${plan.skipped.slice(0, 50).map(s => `<li>Line ${s.line}: ${esc(s.why)}</li>`).join('')}</ul></details>` : ''}<div><button class="primary" data-act="do-import"${plan.add.length + plan.update.length ? '' : ' disabled'}>Import</button></div></div>`;
}

/* ---- Actions ---- */
const current = () => tasks().find(t => t.id === ui.task);
function finish(skipped) {
  const t = current(); if (!t) return; const m = message(t), e = t.enr;
  change(skipped ? 'Step skipped' : 'Logged. The next step is scheduled.', () => {
    const next = { ...e, snooze: null, done: [...e.done, { stepId: t.step.id, day: t.step.day, type: t.step.type, on: OU.today(), at: Date.now(), ...(skipped ? { skipped: true } : { subject: t.step.reply ? 'Reply in the same conversation' : m.subject, body: m.body }) }] };
    if (OU.isOver(next, t.cadence, progress(t.coach))) next.status = 'finished';
    Store.put('enrollment', next); ui.task = null; });
  delete ui.drafts[t.id]; keep(); main.focus({ preventScroll: true });
}
const cadEdit = fn => { const c = structuredClone(Store.get('cadence', ui.cadence)); fn(c); delete c.demo; Store.put('cadence', c); return c; };
const profEdit = fn => { const p = structuredClone(profile()); p.metrics ??= []; p.films ??= []; fn(p); delete p.demo; Store.put('profile', p); return p; };
const logged = (c, text) => [...(c.log || []), { on: OU.today(), at: Date.now(), text }];
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch (e) { toast("Copying isn't allowed here. Select the text and copy it instead."); } }
function addCadence(c) { change('Cadence added', () => Store.put('cadence', c)); ui.cadence = c.id; ui.step = null; render(); }

async function saveFile(filename, data, done) {
  if (!window.claude?.use) { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); return toast(done); }
  const d = await claude.use('downloads'), no = "This view can't save files. Open OutreachU in a browser on a computer.";
  if (!d) return toast(no);
  try { await d.save({ filename, data }); toast(done); } catch (e) { toast(e?.code === 'declined' ? 'The file was not saved.' : e?.code === 'rate_limited' ? 'Another save is still open. Try again in a moment.' : no); }
}

const ACT = {
  undo() { const u = lastUndo; lastUndo = null; $('#toast').innerHTML = ''; if (u) { u(); render(); } },
  retry() { problem = ''; saved(); Store.retry(); },
  close() { dialog.close(); },
  demo() { change('Sample data added', () => { const s = sampleData(uid, OU.today(), OU.addDays); Store.put('profile', { ...s.profile, id: 'me' }); s.coaches.forEach(c => Store.put('coach', c)); Store.put('cadence', s.cadence); s.enrollments.forEach(e => Store.put('enrollment', e)); }); },
  'clear-demo'() { change('Sample data removed', () => { const coaches = new Set(Store.all('coach').filter(c => c.demo).map(c => c.id)), cads = new Set(Store.all('cadence').filter(c => c.demo && !Store.all('enrollment').some(e => e.cadenceId === c.id && !coaches.has(e.coachId))).map(c => c.id));
    Store.all('enrollment').filter(e => e.demo || coaches.has(e.coachId)).forEach(e => Store.remove('enrollment', e.id)); coaches.forEach(id => Store.remove('coach', id)); cads.forEach(id => Store.remove('cadence', id)); Store.all('cadence').filter(c => c.demo).forEach(c => { const x = { ...c }; delete x.demo; Store.put('cadence', x); }); if (profile().demo) Store.remove('profile', 'me'); ui.picked = []; }); },
  task(b) { ui.task = b.dataset.id; render(); if (innerWidth <= 820) $('.composer')?.scrollIntoView(); },
  copy() { const t = current(); if (t) copy(message(t).body); },
  sent: () => finish(false), skip: () => finish(true),
  later() { const t = current(); if (t) change('Moved to tomorrow', () => { edit('enrollment', t.enr.id, { snooze: OU.addDays(OU.today(), 1), snoozeStep: t.step.id }); ui.task = null; }); },
  replied() { const t = current(); if (t) change('Great. Their cadence has stopped so you can answer in person.', () => { edit('enrollment', t.enr.id, { status: 'replied' }); editCoach(t.coach.id, { stage: 'replied', replied: true, log: logged(t.coach, 'Coach replied'), ...(t.step.type === 'email' && t.coach.email_status === 'guessed' ? { email_status: 'confirmed' } : {}) }); ui.task = null; }); },
  bounced() {
    const t = current(); if (!t) return; const on = OU.usesLinkedIn(t.cadence);
    change(on ? 'Marked as bounced. The LinkedIn and call steps carry on without the emails.' : 'Marked as bounced. This coach is out of the cadence until you add a working email.', () => {
      editCoach(t.coach.id, { email_status: 'bounced', log: logged(t.coach, `Email bounced: ${t.coach.email}`) });
      if (!on || OU.isOver(t.enr, t.cadence, { ...progress(t.coach), noEmail: true })) edit('enrollment', t.enr.id, { status: 'stopped' }); ui.task = null; });
  },
  accepted(b) { const c = coachById(b.dataset.id); change('Connected. Your message is ready to send.', () => { editCoach(c.id, { li_accepted: OU.today(), log: logged(c, 'Accepted on LinkedIn') }); const e = activeFor(c.id), w = e && OU.linkedInStep(e, Store.get('cadence', e.cadenceId), { li_accepted: OU.today() }); if (w) ui.task = e.id + ':' + w.step.id; }); },
  'no-accept'(b) { change('Stopped waiting. The other steps carry on.', () => { const e = Store.get('enrollment', b.dataset.id), cad = Store.get('cadence', e.cadenceId), c = coachById(e.coachId), w = OU.linkedInStep(e, cad, progress(c)); const next = { ...e, done: [...e.done, { stepId: w.step.id, day: w.step.day, type: 'li_message', on: OU.today(), at: Date.now(), skipped: true }] }; if (OU.isOver(next, cad, progress(c))) next.status = 'finished'; Store.put('enrollment', next); }); },
  coach: b => open('coach', b.dataset.id), 'new-coach': () => open('coach'), import: () => open('import'), enroll: () => open('enroll'), preview: b => open('preview', b.dataset.id),
  unenroll(b) { dialog.close(); change('Taken out of the cadence', () => edit('enrollment', b.dataset.id, { status: 'stopped' })); },
  unpick() { ui.picked = []; refreshRows(); }, more() { ui.page++; refreshRows(); },
  'delete-coaches'() { const ids = new Set(ui.picked); change(`${plural(ids.size, 'coach', 'coaches')} deleted`, () => { Store.all('enrollment').filter(e => ids.has(e.coachId)).forEach(e => Store.remove('enrollment', e.id)); ids.forEach(id => Store.remove('coach', id)); ui.picked = []; }); },
  async export() {
    const csv = OU.toCSV(filtered().map(x => x.c)), d = window.claude?.use && await claude.use('downloads').catch(() => null);
    if (!d) return copy(csv);
    try { await d.save({ filename: `outreachu-coaches-${OU.today()}.csv`, data: csv }); } catch (e) { toast('The list was not saved.'); }
  },
  'check-paste': () => showPlan($('#paste').value),
  'do-import'() { const p = plan; if (!p || p.error) return; plan = null; dialog.close(); change(`${plural(p.add.length, 'coach', 'coaches')} added, ${p.update.length} updated`, () => { p.add.forEach(saveCoach); p.update.forEach(saveCoach); ui.f = {}; ui.page = 1; }); },
  cadence(b) { ui.cadence = b.dataset.id; ui.step = null; render(); },
  'use-template': b => addCadence(copyTemplate(TEMPLATES[+b.dataset.i], uid)),
  'new-cadence': () => addCadence({ id: uid(), name: 'New cadence', steps: [{ id: uid(), day: 1, type: 'email', subject: '', body: 'Coach {{coach_last_name}},\n\n' }] }),
  'copy-cadence'() { const c = Store.get('cadence', ui.cadence); addCadence(copyTemplate({ ...c, name: c.name + ' copy' }, uid)); },
  'delete-cadence'() { const id = ui.cadence, n = Store.all('enrollment').filter(e => e.cadenceId === id && e.status === 'active'); change(n.length ? `Cadence deleted. ${plural(n.length, 'coach', 'coaches')} taken out of it.` : 'Cadence deleted', () => { n.forEach(e => edit('enrollment', e.id, { status: 'stopped' })); Store.remove('cadence', id); ui.cadence = null; }); },
  step(b) { ui.step = b.dataset.id; render(); $('#step-' + ui.step)?.scrollIntoView({ block: 'center' }); },
  'add-step'(b) { const s = { id: uid(), day: 1, type: b.dataset.type, subject: '', body: '' }; change('Step added', () => cadEdit(c => { if (c.steps.length) s.day = Math.max(...c.steps.map(x => x.day)) + 3; if (s.type === 'email' && c.steps.some(x => x.type === 'email')) s.reply = true; c.steps.push(s); })); ACT.step({ dataset: { id: s.id } }); },
  'add-linkedin'() {
    const c = Store.get('cadence', ui.cadence), has = t => c.steps.some(s => s.type === t), add = TEMPLATES[0].steps.filter(s => /^li_/.test(s.type) && !has(s.type)).map(s => ({ ...s, id: uid() }));
    if (!add.length) return toast('This cadence already has a LinkedIn request and message.');
    change('LinkedIn steps added', () => cadEdit(x => x.steps.push(...add))); ACT.step({ dataset: { id: add[0].id } });
  },
  'delete-step'(b) { change('Step removed', () => cadEdit(c => { c.steps = c.steps.filter(s => s.id !== b.dataset.id); })); },
  insert(b) { const t = $('#body-' + b.dataset.id); t.setRangeText(`{{${b.dataset.key}}}`, t.selectionStart, t.selectionEnd, 'end'); t.focus(); t.dispatchEvent(new Event('input', { bubbles: true })); },
  'add-pair'(b) { const k = b.dataset.list; profEdit(p => p[k].push(k === 'films' ? { label: '', url: '' } : { label: '', value: '' })); render(); $(`#${k}-l-${profile()[k].length - 1}`)?.focus(); },
  'del-pair'(b) { change('Removed', () => profEdit(p => p[b.dataset.list].splice(+b.dataset.i, 1))); },
  suggest() { profEdit(p => { p.metrics = positionHints(p.position).metrics.map(label => ({ label, value: '' })); }); render(); },
  'new-wording'() { change('Emails updated to the new wording', () => { cadences().forEach(c => { if (oldSteps(c).length) Store.put('cadence', { ...c, steps: c.steps.map(refreshStep) }); }); if (profile().demo) { const s = sampleData(uid, OU.today(), OU.addDays).profile; Store.put('profile', { ...profile(), proof: s.proof, season_line: s.season_line }); } }); },
  async 'one-pager'(b) {
    b.disabled = true;
    try { const p = profile(); await saveFile(OnePager.filename(p), await OnePager.build(p), 'One-pager saved. Attach it in Gmail before you send.'); }
    catch (e) { console.warn(e); toast("The PDF couldn't be made. Please try again."); }
    finally { b.disabled = false; }
  },
  async 'film-picture'() { drawFilm(); const data = await new Promise(ok => $('#film-pic').toBlob(ok, 'image/png')); await saveFile(OnePager.filename(profile()).replace(/\.pdf$/, '-film.png'), data, 'Picture saved. Add it to your Gmail signature next.'); },
  'copy-signature'() {
    const el = $('#signature'), range = document.createRange(), sel = getSelection(); range.selectNodeContents(el); sel.removeAllRanges(); sel.addRange(range);
    let done = false; try { done = document.execCommand('copy'); } catch (e) { /* handled below */ }
    if (done) sel.removeAllRanges(); toast(done ? 'Signature copied. Paste it into your Gmail settings.' : 'The signature is selected. Press Ctrl+C, or Cmd+C on a Mac, to copy it.');
  },
  'copy-profile'() { const p = profile(); copy([p.name, [p.position, p.grad_year && 'Class of ' + p.grad_year].filter(Boolean).join(', '), [p.high_school, p.hometown].filter(Boolean).join(', '), '', ...[['Height', p.height], ['Weight', p.weight], ['GPA', p.gpa], ...(p.metrics || []).map(m => [m.label, m.value])].filter(x => x[1]).map(x => x.join(': ')), '', p.bio, ...(p.films || []).filter(f => f.url).map(f => `${f.label || 'Film'}: ${f.url}`), [p.email, p.phone].filter(Boolean).join(' | ')].filter(x => x != null).join('\n')); }
};
function refreshRows() { const r = $('#rows'); if (r) r.innerHTML = rows(); }

document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; if (b.type === 'button' || b.type === 'submit') e.preventDefault(); ACT[b.dataset.act]?.(b); keep(); });
document.addEventListener('submit', e => {
  e.preventDefault(); const f = e.target, v = Object.fromEntries(new FormData(f));
  for (const k in v) v[k] = String(v[k]).trim();
  if (f.dataset.form === 'coach') {
    const id = ui.form.arg, err = !(v.coach_name || v.email) ? 'Add a name or an email address.' : v.email && !OU.validEmail(v.email) ? 'That email address looks incomplete.' : '';
    if (err) { $('#form-error').textContent = err; return; }
    const { note, ...c } = v, old = id ? coachById(id) : null; dialog.close();
    change(old ? 'Coach saved' : 'Coach added', () => {
      const next = { ...old, ...c, id: id || uid() }; if (note) next.log = logged(next, note);
      if (c.stage && c.stage !== old?.stage) { next.log = logged(next, `Moved to ${STAGES[c.stage]}`); if (c.stage !== 'closed') next.replied = true; const a = activeFor(id); if (a) edit('enrollment', a.id, { status: 'replied' }); }
      if (old && c.email !== (old.email || '') && c.email_status === (old.email_status || '')) { next.email_status = ''; delete next.email_note; } // a newly typed address doesn't inherit the old one's label
      if (!next.email_status) delete next.email_status;
      if (next.email_status === 'bounced') { const a = activeFor(id); if (a) edit('enrollment', a.id, { status: 'stopped' }); }
      // Remember which directory details the athlete corrected, so a refresh leaves those alone.
      if (old?.listed) { const mine = OU.COLUMNS.filter(k => k in c && !/^email_/.test(k) && c[k] !== (old[k] || '')); if (mine.length) next.mine = [...new Set([...(old.mine || []), ...mine])]; }
      saveCoach(next); });
  }
  if (f.dataset.form === 'enroll') {
    const list = eligible(v.cadence).filter(c => v.guesses || !f.elements.guesses || c.email_status !== 'guessed'), starts = OU.staggerStarts(list.length, v.start, +v.per); dialog.close();
    change(`${plural(list.length, 'coach', 'coaches')} added to the cadence`, () => { list.forEach(saveCoach); list.forEach((c, i) => Store.put('enrollment', { id: uid(), coachId: c.id, cadenceId: v.cadence, start: starts[i], status: 'active', done: [] })); ui.picked = []; });
    location.hash = 'today';
  }
});
let typing;
const lazily = fn => { clearTimeout(typing?.t); if (typing && typing.key !== fn.key) typing.fn(); typing = { fn, key: fn.key, t: setTimeout(() => { typing = null; fn(); }, 450) }; };
const settle = () => { if (typing) { clearTimeout(typing.t); const f = typing.fn; typing = null; f(); } };
document.addEventListener('input', e => {
  const el = e.target, d = el.dataset, val = el.type === 'checkbox' ? el.checked : el.value;
  const later = (key, fn) => { fn.key = key; lazily(fn); };
  if (d.in === 'q') { ui.f.q = val; ui.page = 1; refreshRows(); }
  if (d.in === 'subject' || d.in === 'body') { const t = current(), m = message(t); ui.drafts[t.id] = { subject: m.subject, body: m.body, ...ui.drafts[t.id], [d.in]: val }; $('#ready').innerHTML = ready(t); }
  if (d.in === 'why') {
    const t = current(), draft = ui.drafts[t.id], old = String(el.dataset.was ?? t.coach.why ?? '').trim(), now = val.trim();
    if (draft?.body) { if (now) draft.body = old && draft.body.includes(old) ? draft.body.replace(old, () => now) : draft.body.replace(/\{\{\s*why_school\s*\}\}/, () => now); el.dataset.was = now || old; }
    const live = { ...t, coach: { ...t.coach, why: val } }, m = message(live);
    $('#body').value = m.body; $('#ready').innerHTML = ready(live, m); later('why' + d.id, () => editCoach(d.id, { why: now }));
  }
  if (d.cad) later('cad', () => cadEdit(c => { c.name = val || 'Untitled cadence'; }));
  if (d.step && d.step !== 'day' && el.tagName !== 'SELECT' && el.type !== 'checkbox') { const id = ui.cadence; later(d.step + d.id, () => { if (ui.cadence === id) cadEdit(c => { const s = c.steps.find(x => x.id === d.id); if (s) { s[d.step] = val; const v = $('#rev-' + s.id); if (v) v.innerHTML = stepReview(s); } }); }); }
  if (d.prof) { later('p' + d.prof, () => { const p = profEdit(p => { p[d.prof] = val.trim(); }); drawProfile(p); }); }
  if (d.list && d.k) later(d.list + d.i + d.k, () => { const p = profEdit(p => { if (p[d.list][+d.i]) p[d.list][+d.i][d.k] = val.trim(); }); drawProfile(p); });
  keep();
});
document.addEventListener('change', async e => {
  const el = e.target, d = el.dataset; settle();
  if (el.id === 'enroll-cadence') { const { cadence, ...rest } = Object.fromEntries(new FormData(el.form)); open('enroll', cadence, { start: rest.start, per: rest.per }); $('#enroll-cadence').focus(); }
  if ('sig' in d) profEdit(p => { p.sig_on = el.checked; });
  if (d.filter) { ui.f[d.filter] = el.value; ui.page = 1; refreshRows(); }
  if (d.pick) { ui.picked = el.checked ? [...ui.picked, d.pick] : ui.picked.filter(x => x !== d.pick); refreshRows(); $(`[data-pick="${d.pick}"]`)?.focus(); }
  if (d.actChange === 'all') { const ids = filtered().map(x => x.c.id), s = new Set(ui.picked); ids.forEach(i => el.checked ? s.add(i) : s.delete(i)); ui.picked = [...s]; refreshRows(); $('#all')?.focus(); }
  if (d.step === 'day' || d.step === 'type' || d.step === 'reply') { cadEdit(c => { const s = c.steps.find(x => x.id === d.id); s[d.step] = d.step === 'day' ? Math.min(365, Math.max(1, Math.round(+el.value) || 1)) : d.step === 'reply' ? el.checked : el.value; if (s.type !== 'email') delete s.reply; }); render(); document.getElementById(el.id)?.focus(); }
  if (el.id === 'still' && el.files[0]) { try { still = await createImageBitmap(el.files[0]); drawFilm(); } catch (x) { toast('That picture type can\'t be opened. Use a screenshot, JPG or PNG.'); } }
  if (el.id === 'file' && el.files[0]) showPlan(await el.files[0].text());
  keep();
});
// Save half-typed text before a click replaces the screen.
document.addEventListener('click', settle, true);
addEventListener('pagehide', settle);
addEventListener('hashchange', () => { settle(); if (dialog.open) dialog.close(); render(); scrollTo(0, 0); });
dialog.addEventListener('close', () => { ui.form = null; plan = null; });
dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
addEventListener('claude:export', e => { if (view() === 'coaches') e.detail.setRows('#rows', filtered().map(({ c, s }) => ({ Coach: c.coach_name, Title: c.title, School: c.school, Division: c.division, Conference: c.conference, State: c.state, Email: c.email, 'Email type': EMAIL[c.email_status] || '', Status: s[1], Source: c.source_url }))); });

/* A new version of the page reloads it: carry over what was on screen. */
function keep() { window.claude?.hot?.snapshot(() => { const f = dialog.open && dialog.querySelector('form'); return { ui, values: f ? Object.fromEntries(new FormData(f)) : null }; }); }
async function loadDirectory() {
  try { const r = await fetch('data/coaches.csv', { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(r.status); directory = OU.readDirectory(await r.text()); }
  catch (e) { console.warn('Coach directory not loaded', e); }
}
function start(before) {
  const listed = loadDirectory();
  if (before?.ui) ui = { ...ui, ...before.ui }; const form = ui.form; ui.form = null; render();
  Store.load((what, err) => {
    if (what === 'saving') return;
    if (what === 'saved') { problem = ''; return saved(); }
    if (what === 'failed') { problem = err?.code === 'quota_exceeded' ? 'Storage is full. Delete some coaches.' : "Your last change isn't saved yet."; return saved(); }
    if (what === 'remote') { if (!dialog.open && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) render(); return; }
    if (what === 'ready') return void listed.then(() => { state = what; render(); if (form) open(form.name, form.arg, before.values); });
    state = what; render();
  });
}
window.claude?.hot?.ready ? claude.hot.ready(start) : start(window.claude?.hot?.data);
}
