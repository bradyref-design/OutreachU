const test = require('node:test'), assert = require('node:assert');
const OU = require('../app/js/logic.js');
const cad = { steps: [{ id: 'a', day: 1 }, { id: 'c', day: 7 }, { id: 'b', day: 4 }] };
const enr = (done = [], more = {}) => ({ status: 'active', start: '2026-12-30', done, ...more });

test('first step is due on the start date', () => assert.equal(OU.nextStep(enr(), cad).due, '2026-12-30'));
test('steps run in day order and cross the new year', () => {
  const n = OU.nextStep(enr([{ stepId: 'a', day: 1, on: '2026-12-30' }]), cad);
  assert.deepEqual([n.step.id, n.due, n.number], ['b', '2027-01-02', 2]);
});
test('a late step pushes the next one back', () => assert.equal(OU.nextStep(enr([{ stepId: 'a', day: 1, on: '2027-01-05' }]), cad).due, '2027-01-08'));
test('postponing moves the date later, never earlier', () => {
  assert.equal(OU.nextStep(enr([], { snooze: '2027-01-03' }), cad).due, '2027-01-03');
  assert.equal(OU.nextStep(enr([], { snooze: '2026-12-01' }), cad).due, '2026-12-30');
});
test('nothing is due after the last step or once a coach replies', () => {
  assert.equal(OU.nextStep(enr([{ stepId: 'c', day: 7, on: '2027-01-05' }]), cad), null);
  assert.equal(OU.nextStep(enr([], { status: 'replied' }), cad), null);
});
test('a step deleted from the cadence does not restart the coach', () => assert.equal(OU.nextStep(enr([{ stepId: 'gone', day: 5, on: '2027-01-01' }]), cad).step.id, 'c'));
test('new coaches are spread out by day', () => assert.deepEqual(OU.staggerStarts(5, '2026-12-31', 2), ['2026-12-31', '2026-12-31', '2027-01-01', '2027-01-01', '2027-01-02']));
test('last names skip suffixes and titles', () => {
  assert.equal(OU.lastName('Terry Mason Jr.'), 'Mason'); assert.equal(OU.lastName('Coach Lee Donnelly III'), 'Donnelly'); assert.equal(OU.lastName(''), '');
});
test('empty fields stay visible and are reported', () => {
  const r = OU.fill('Coach {{coach_last_name}}, {{ why_school }} {{nope}}', OU.mergeValues({}, { coach_name: 'Al Fox' }));
  assert.equal(r.text, 'Coach Fox, {{why_school}} {{nope}}'); assert.deepEqual(r.missing, ['why_school', 'nope']);
});
test('a value containing $& is inserted as written', () => assert.equal(OU.fill('{{school}}', { school: 'A $& B' }).text, 'A $& B'));
test('CSV handles quotes, commas, line breaks and a BOM', () => assert.deepEqual(OU.parseCSV('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]));

const H = OU.COLUMNS.join(',') + '\n'; let n = 0; const id = () => 'n' + ++n;
test('import adds, updates and keeps personal notes', () => {
  const old = [{ id: '1', school: 'X U', coach_name: 'Al Fox', email: 'fox@x.edu', sport: 'Football', title: 'Old', why: 'keep me' }];
  const p = OU.planImport(H + 'X U,FCS,C,FL,Football,Al Fox,New title,FOX@x.edu,https://x.edu,2026-12-21\nY U,D2,C,GA,Football,Bo Ray,HC,bo@y.edu,,', old, id);
  assert.equal(p.add.length, 1); assert.equal(p.update.length, 1);
  assert.equal(p.update[0].why, 'keep me'); assert.equal(p.update[0].title, 'New title'); assert.equal(old[0].title, 'Old');
});
test('importing the same file twice changes nothing the second time', () => {
  const csv = H + 'Y U,D2,C,GA,Football,Bo Ray,HC,bo@y.edu,,';
  const again = OU.planImport(csv, OU.planImport(csv, [], id).add, id);
  assert.deepEqual([again.add.length, again.update.length, again.same], [0, 0, 1]);
});
test('coaches sharing one office address stay separate people', () => assert.equal(OU.planImport(H + 'Y,,,,F,Bo Ray,,fb@y.edu,,\nY,,,,F,Cy Orr,,fb@y.edu,,', [], id).add.length, 2));
test('a bad address is dropped but the coach is kept', () => {
  const p = OU.planImport(H + 'Y,,,,F,Bo Ray,,bo at y,,', [], id);
  assert.equal(p.add[0].email, undefined); assert.equal(p.noEmail, 1); assert.equal(p.skipped.length, 1);
});
test('a file with the wrong columns is refused', () => assert.ok(OU.planImport('foo,bar\n1,2', [], id).error));
test('export and import round trip, with formulas made safe', () => {
  const c = { school: 'A, "B"', coach_name: '=HYPERLINK(1)', email: 'a@b.edu' };
  assert.deepEqual(OU.parseCSV(OU.toCSV([c]))[1].slice(0, 1), ['A, "B"']); assert.match(OU.toCSV([c]), /'=HYPERLINK/);
});

const row = (email, st) => `${OU.COLUMNS.join(',')}\nX U,FCS,C,FL,Football,Al Fox,ST,${email},,,${st}`;
const reimport = (old, email, st) => { const c = { id: '1', school: 'X U', division: 'FCS', conference: 'C', state: 'FL', sport: 'Football', coach_name: 'Al Fox', title: 'ST', ...old }; const p = OU.planImport(row(email, st), [c], id); assert.equal(p.add.length, 0); const r = p.update[0] || c; return [r.email, r.email_status]; };
test('email status is imported and counted, and is optional', () => {
  const p = OU.planImport(row('a@x.edu', 'Guessed'), [], id);
  assert.deepEqual([p.add[0].email_status, p.guessed], ['guessed', 1]);
  assert.equal(OU.planImport(row('', 'none'), [], id).add[0].email_status, undefined);
  assert.equal(OU.planImport('school,coach_name,email\nX,Al Fox,a@x.edu', [], id).add[0].email_status, undefined);
});
test('a guess never replaces a better address', () => {
  assert.deepEqual(reimport({ email: 'real@x.edu', email_status: 'posted' }, 'g@x.edu', 'guessed'), ['real@x.edu', 'posted']);
  assert.deepEqual(reimport({ email: 'typed@x.edu' }, 'g@x.edu', 'guessed'), ['typed@x.edu', undefined]);
  assert.deepEqual(reimport({ email: 'real@x.edu', email_status: 'posted' }, 'real@x.edu', 'guessed'), ['real@x.edu', 'posted']);
  assert.deepEqual(reimport({ email: 'ok@x.edu', email_status: 'confirmed' }, '', 'none'), ['ok@x.edu', 'confirmed']);
});
test('a posted address replaces a guess, and a bounced guess stays bounced', () => {
  assert.deepEqual(reimport({ email: 'g@x.edu', email_status: 'guessed' }, 'real@x.edu', 'posted'), ['real@x.edu', 'posted']);
  assert.deepEqual(reimport({ email: 'g@x.edu', email_status: 'bounced' }, 'g@x.edu', 'guessed'), ['g@x.edu', 'bounced']);
  assert.deepEqual(reimport({ email: 'g@x.edu', email_status: 'bounced' }, 'h@x.edu', 'guessed'), ['h@x.edu', 'guessed']);
});

test('the note about an address follows that address', () => {
  const old = { id: '1', school: 'X U', coach_name: 'Al Fox', email: 'g@x.edu', email_status: 'guessed', email_note: 'flast' };
  assert.equal(OU.mergeCoach(old, { email: 'real@x.edu', email_status: 'posted' }).email_note, undefined);
  assert.equal(OU.mergeCoach({ ...old, email: 'real@x.edu', email_status: 'posted', email_note: undefined }, { email: 'g@x.edu', email_status: 'guessed', email_note: 'flast' }).email_note, undefined);
  assert.equal(OU.mergeCoach(old, { email: 'g@x.edu', email_status: 'guessed', email_note: 'first.last' }).email_note, 'first.last');
});
test('a shared address on many coaches keeps every coach', () => {
  const csv = 'school,coach_name,email,email_status\n' + ['Al Fox', 'Bo Fox', 'Cy Orr'].map(n => `X U,${n},fb@x.edu,shared`).join('\n');
  assert.equal(OU.planImport(csv, [], id).add.length, 3);
});

const dir = rows => OU.readDirectory('coach_id,status,' + OU.COLUMNS.join(',') + '\n' + rows.join('\n'));
const line = (cid, st, name, title, email, es, school = 'X U') => `${cid},${st},${school},FBS,C,FL,Football,${name},${title},${email},https://x.edu,2026-12-21,${es},`;
test('the directory shows active coaches and hides ones who left', () => {
  const list = OU.joinDirectory([], dir([line('a1', 'active', 'Al Fox', 'ST', 'fox@x.edu', 'posted'), line('b1', 'left', 'Bo Ray', 'HC', '', 'none')]));
  assert.deepEqual(list.map(c => c.id), ['a1']);
});
test('a refresh updates the title and keeps notes, stage and history', () => {
  const rec = { id: 'a1', school: 'X U', coach_name: 'Al Fox', sport: 'Football', title: 'ST', email: 'g@x.edu', email_status: 'guessed', why: 'w', stage: 'talking', log: [1] };
  const [c] = OU.joinDirectory([rec], dir([line('a1', 'active', 'Al Fox', 'Head Coach', 'fox@x.edu', 'posted')]));
  assert.deepEqual([c.title, c.email, c.email_status, c.why, c.stage, c.log], ['Head Coach', 'fox@x.edu', 'posted', 'w', 'talking', [1]]);
});
test("the athlete's own corrections and confirmed emails survive a refresh", () => {
  const rows = dir([line('a1', 'active', 'Al Fox', 'HC', 'fox@x.edu', 'posted')]), base = { id: 'a1', school: 'X U', coach_name: 'Al Fox' };
  assert.equal(OU.joinDirectory([{ ...base, title: 'Mine', mine: ['title'] }], rows)[0].title, 'Mine');
  assert.equal(OU.joinDirectory([{ ...base, email: 'typed@x.edu', mine: ['email'] }], rows)[0].email, 'typed@x.edu');
  assert.equal(OU.joinDirectory([{ ...base, email: 'ok@x.edu', email_status: 'confirmed' }], rows)[0].email, 'ok@x.edu');
  assert.equal(OU.joinDirectory([{ ...base, email: 'fox@x.edu', email_status: 'bounced' }], rows)[0].email_status, 'bounced');
});
test('a saved coach who leaves stays visible and marked', () => {
  const [c] = OU.joinDirectory([{ id: 'a1', school: 'X U', coach_name: 'Al Fox', why: 'w' }], dir([line('a1', 'left', 'Al Fox', 'HC', '', 'none')]));
  assert.ok(c.gone); assert.equal(c.why, 'w');
});
test('a coach imported earlier is joined to the directory, not doubled', () => {
  const list = OU.joinDirectory([{ id: 'old', school: 'X U', coach_name: 'Al Fox', sport: 'Football', why: 'w' }], dir([line('a1', 'active', 'Al Fox', 'HC', 'fox@x.edu', 'posted')]));
  assert.deepEqual([list.length, list[0].id, list[0].title], [1, 'old', 'HC']);
});

const brady = { subject: '2027 K, consistent from 50', first: true, school: 'USF', why: 'I saw you are losing a kicker to the portal',
  body: 'Hi Coach Smith,\n\nI am a kicker from Newsome and I want to play for USF. This season I was 9/10 on Field Goals and 100 percent within 40. I saw you are losing a kicker to the portal and wanted to know your needs are for 2027. My film is linked below and would love to connect over the phone to talk more.\n\nbest, Brady\nhttps://example.com/film' };
const stops = x => OU.review(x).filter(r => r.level === 'stop').length;
test("Brady's own example, with the class year added, passes with nothing to fix", () => assert.deepEqual(OU.review(brady), []));
test('banned openers are held', () => {
  for (const line of ['I hope this email finds you well.', 'Hope this email finds you well', 'Hope you are enjoying your day!', "I hope you're doing well.", 'My name is Al.', "For those of you who don't know me"])
    assert.ok(stops({ ...brady, body: line + '\n' + brady.body }), line);
});
test('ordinary uses of hope are not held', () => { for (const line of ['I hope to visit in June.', 'I hope you can come see me play.', 'I hope to compete for you.']) assert.equal(stops({ ...brady, body: brady.body + line }), 0, line); });
test('reasons must be real and particular to the school', () => {
  const bad = ['', 'Go Bulls', 'I love your great football program and culture', 'You have an amazing school and tradition'];
  bad.forEach(w => assert.ok(OU.reasonProblem(w, 'USF'), w));
  assert.ok(OU.reasonProblem(brady.why, 'USF', 'UCF'));
  ['I saw two safeties graduate in May.', 'I watched your win against Troy and love how your team blocks.', 'Your engineering major is the one I want.'].forEach(w => assert.equal(OU.reasonProblem(w, 'USF'), '', w));
});
test('long emails and vague subjects get advice, not a hold', () => {
  const r = OU.review({ ...brady, subject: '2027 recruiting', body: brady.body + ' word'.repeat(60) });
  assert.equal(r.length, 2); assert.ok(r.every(x => x.level === 'fix'));
});
test('names read naturally for any position and school', () => {
  const v = (position, school, high_school) => { const m = OU.mergeValues({ position, high_school }, { school }); return [m.a_position, m.school, m.high_school]; };
  assert.deepEqual(v('Offensive Tackle', 'University of Central Florida', 'Newsome High School'), ['an offensive tackle', 'Central Florida', 'Newsome']);
  assert.deepEqual(v('QB', 'Penn State University', 'Jesuit'), ['a QB', 'Penn State', 'Jesuit']);
  assert.equal(v('Safety', 'Boston University', '')[1], 'Boston University');
  assert.equal(OU.mergeValues({}, { school: 'University of Central Florida', nick: 'UCF' }).school, 'UCF');
});
test('every template passes its own checks', () => {
  const vm = require('vm'), fs = require('fs'), T = vm.runInNewContext(fs.readFileSync(require('path').join(__dirname, '../app/js/templates.js'), 'utf8') + ';TEMPLATES');
  const prof = { name: 'Al Fox', position: 'Linebacker', grad_year: '2028', high_school: 'Jesuit High School', phone: '555-0100', proof: '112 tackles', season_line: 'This season I had 112 tackles', films: [{ url: 'https://example.com/f' }] };
  const coach = { coach_name: 'Bo Ray', school: 'X State University', why: 'I saw two linebackers graduate in May' }, v = OU.mergeValues(prof, coach);
  for (const t of T) for (const s of t.steps.filter(x => x.type === 'email')) {
    const a = OU.fill(s.subject, v), b = OU.fill(s.body, v);
    assert.deepEqual([...a.missing, ...b.missing], []);
    assert.deepEqual(OU.review({ subject: a.text, body: b.text, first: !s.reply, why: coach.why, school: 'X State' }), [], t.name);
    if (!s.reply) assert.deepEqual(OU.review({ subject: s.subject, body: s.body, first: true, template: true }), []);
  }
});

const liCad = { steps: [{ id: 'e1', day: 1, type: 'email' }, { id: 'e2', day: 4, type: 'email' }, { id: 'm', day: 2, type: 'li_message' }, { id: 'c', day: 2, type: 'li_connect' }] };
const did = (stepId, day, type, on, more) => ({ stepId, day, type, on, ...more });
test('the LinkedIn message sits right after the request', () => assert.deepEqual(OU.sortSteps(liCad.steps).map(s => s.id), ['e1', 'c', 'm', 'e2']));
test('waiting for a coach to accept never holds up the emails', () => {
  const e = enr([did('e1', 1, 'email', '2026-12-30'), did('c', 2, 'li_connect', '2026-12-31')]);
  assert.deepEqual([OU.nextStep(e, liCad).step.id, OU.nextStep(e, liCad).due], ['e2', '2027-01-02']);
  assert.equal(OU.linkedInStep(e, liCad).waiting, true);
  const on = OU.linkedInStep(e, liCad, { li_accepted: '2027-01-05' }); assert.deepEqual([on.step.id, on.due], ['m', '2027-01-05']);
});
test('the message is not offered before a request, or after the request was skipped', () => {
  assert.equal(OU.linkedInStep(enr(), liCad), null);
  assert.equal(OU.linkedInStep(enr([did('c', 2, 'li_connect', '2026-12-31', { skipped: true })]), liCad), null);
});
test('sending the message late does not move the emails', () => {
  const e = enr([did('e1', 1, 'email', '2026-12-30'), did('c', 2, 'li_connect', '2026-12-31'), did('m', 2, 'li_message', '2027-01-20')]);
  assert.equal(OU.nextStep(e, liCad).due, '2027-01-02');
});
test('a coach already connected skips the request, and one without email skips emails', () => {
  assert.equal(OU.nextStep(enr([did('e1', 1, 'email', '2026-12-30')]), liCad, { li_accepted: '2026-01-01' }).step.id, 'e2');
  assert.equal(OU.nextStep(enr(), liCad, { noEmail: true }).step.id, 'c');
});
test('a cadence is over only when nothing is left to do or wait for', () => {
  const e = enr([did('e1', 1, 'email', '2026-12-30'), did('c', 2, 'li_connect', '2026-12-31'), did('e2', 4, 'email', '2027-01-02')]);
  assert.equal(OU.isOver(e, liCad), false); e.done.push(did('m', 2, 'li_message', '2027-01-03', { skipped: true })); assert.equal(OU.isOver(e, liCad), true);
});

test('positions are abbreviated the way coaches write them', () => {
  assert.deepEqual(['Kicker', 'Long Snapper', 'Kicker / Punter', 'Offensive Tackle', 'QB', 'Rover'].map(OU.shortPosition), ['K', 'LS', 'K/P', 'OT', 'QB', 'Rover']);
});
test('the message carries the full signature until it is set up in Gmail', () => {
  const p = { name: 'Al Fox', grad_year: '2027', position: 'Kicker', phone: '555-0100', films: [{ url: 'https://x.co/f' }] };
  assert.equal(OU.mergeValues(p).signature, 'Al Fox\n2027 Kicker\n555-0100');
  assert.equal(OU.mergeValues({ ...p, sig_on: true }).signature, 'Al'); assert.equal(OU.mergeValues({}).signature, '');
});
test('a subject without a class year gets advice', () => assert.match(OU.review({ ...brady, subject: 'Consistent from 50' })[0].text, /class year/));
