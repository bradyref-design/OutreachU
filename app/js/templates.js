/* Cadence templates people can copy, and the optional sample data. */
const TEMPLATES = [
  { name: 'First introduction', about: 'A short first email, two follow-ups, LinkedIn and a call over two weeks. Good for most schools.', steps: [
    { day: 1, type: 'email', subject: '{{grad_year}} {{position_short}}, {{proof}}', body: "Hi Coach {{coach_last_name}},\n\nI am {{a_position}} from {{high_school}} and I want to play for {{school}}. {{season_line}} Here is my film: {{film_link}}\n\n{{why_school}} Are you taking a {{grad_year}} {{position}}, and should I come to your camp?\n\nMy one-page profile is attached.\n\nBest,\n{{signature}}" },
    { day: 4, type: 'email', reply: true, subject: '', body: "Hi Coach {{coach_last_name}},\n\nDid you get a chance to watch my film? {{film_link}}\n\nWhere do you stand at {{position}} for {{grad_year}}?\n\nBest,\n{{first_name}}" },
    { day: 7, type: 'call', subject: 'Call the football office', body: "Hi, this is {{full_name}}, {{a_position}} from {{high_school}}. I emailed Coach {{coach_last_name}} this week about {{school}}'s needs for {{grad_year}}. When is a good time to catch the coach?" },
    { day: 10, type: 'email', reply: true, subject: '', body: "Hi Coach {{coach_last_name}},\n\nI want to compete in front of your staff. Which of your camps should I be at?\n\nBest,\n{{first_name}}" },
    { day: 14, type: 'social', subject: 'Follow the coach and program', body: 'Follow Coach {{coach_last_name}} and the {{school}} program account. Watch for roster news you can use in your next email.' },
    { day: 2, type: 'li_connect', subject: 'Connect on LinkedIn', body: "Find Coach {{coach_last_name}} on LinkedIn and send a connection request. You don't need to add a note. Your message comes next, once they accept." },
    { day: 2, type: 'li_message', subject: 'LinkedIn message', body: "Hi Coach {{coach_last_name}}, thanks for connecting. I'm a {{grad_year}} {{position}} looking to play at {{school}}. Who is the best person to speak to about this position? Any help is appreciated." } ] },
  { name: 'New film update', about: 'Three light touches for coaches who already know your name.', steps: [
    { day: 1, type: 'email', subject: '{{grad_year}} {{position_short}}, new film: {{proof}}', body: "Hi Coach {{coach_last_name}},\n\nI have new film: {{film_link}}\n\n{{season_line}} {{why_school}} What would you want to see from me next?\n\nMy updated one-page profile is attached.\n\nBest,\n{{signature}}" },
    { day: 6, type: 'email', reply: true, subject: '', body: "Hi Coach {{coach_last_name}},\n\nWhat did you think of the new film? {{film_link}}\n\nBest,\n{{first_name}}" },
    { day: 12, type: 'call', subject: 'Short check-in call', body: 'Ask what the coach thought of the new film, and what the next step would be.' } ] },
  { name: 'Before and after a camp', about: 'Get on their radar before you arrive and write back while they remember you.', steps: [
    { day: 1, type: 'email', subject: '{{grad_year}} {{position_short}} at your camp, {{proof}}', body: "Hi Coach {{coach_last_name}},\n\nI am {{a_position}} from {{high_school}} and I will be at your camp. {{season_line}} Here is my film: {{film_link}}\n\n{{why_school}} What do you want to see from {{a_position}} that day?\n\nMy one-page profile is attached.\n\nBest,\n{{signature}}" },
    { day: 8, type: 'task', subject: 'Write down what you worked on at camp', body: 'Note one thing Coach {{coach_last_name}} told you. Use it in the next email.' },
    { day: 9, type: 'email', reply: true, subject: '', body: "Hi Coach {{coach_last_name}},\n\nThank you for the work at camp. Where do I stand with you for {{grad_year}}?\n\nBest,\n{{first_name}}" } ] },
  { name: 'LinkedIn first', about: 'Connect on LinkedIn, message when they accept, then email. Also works for coaches with no email address.', steps: [
    { day: 1, type: 'li_connect', subject: 'Connect on LinkedIn', body: "Find Coach {{coach_last_name}} on LinkedIn and send a connection request. You don't need to add a note. Your message comes next, once they accept." },
    { day: 1, type: 'li_message', subject: 'LinkedIn message', body: "Hi Coach {{coach_last_name}}, thanks for connecting. I'm a {{grad_year}} {{position}} looking to play at {{school}}. Who is the best person to speak to about this position? Any help is appreciated." },
    { day: 4, type: 'email', subject: '{{grad_year}} {{position_short}}, {{proof}}', body: "Hi Coach {{coach_last_name}},\n\nI am {{a_position}} from {{high_school}} and I want to play for {{school}}. {{season_line}} Here is my film: {{film_link}}\n\n{{why_school}} Are you taking a {{grad_year}} {{position}}, and should I come to your camp?\n\nMy one-page profile is attached.\n\nBest,\n{{signature}}" },
    { day: 9, type: 'email', reply: true, subject: '', body: "Hi Coach {{coach_last_name}},\n\nDid you get a chance to watch my film? {{film_link}}\n\nWhere do you stand at {{position}} for {{grad_year}}?\n\nBest,\n{{first_name}}" } ] }
];

/* Examples shown as hints. Athletes write their own; nothing here goes into an email. */
const POSITIONS = [
  [/kick/i, '9/10 on FGs, consistent from 50', 'This season I was 9/10 on field goals and 100 percent within 40.', ['Field goals made', 'Longest field goal', 'Kickoff average', 'Kickoff hang time']],
  [/punt/i, '43-yard average, 4.4 hang time', 'This season I averaged 43 yards and put 14 punts inside the 20.', ['Punt average', 'Hang time', 'Punts inside the 20']],
  [/snap/i, '0.70 snaps, no misses', 'This season I had 61 punt snaps and none were off target.', ['Punt snap time', 'Field goal snap time', '40-yard dash']],
  [/quarterback|^qb/i, '68 percent as a junior', 'This season I completed 68 percent with 24 touchdowns and 5 interceptions.', ['Completion percentage', 'Passing yards', 'Touchdowns to interceptions', '40-yard dash']],
  [/running|^rb|fullback/i, '7.1 yards a carry', 'This season I ran for 1,240 yards at 7.1 a carry.', ['Rushing yards', 'Yards per carry', '40-yard dash', 'Bench press']],
  [/receiver|^wr|tight end|^te/i, '4.5 and 61 catches', 'This season I had 61 catches for 980 yards.', ['Catches', 'Receiving yards', '40-yard dash', 'Vertical jump']],
  [/offensive (line|tackle|guard)|^ol|^guard|^center|offensive lineman/i, 'One sack allowed in 12 games', 'This season I started 12 games at left tackle and allowed one sack.', ['Sacks allowed', 'Games started', 'Bench press', 'Squat']],
  [/defensive (line|end|tackle)|^dl|^de|edge|nose/i, '11 sacks in 12 games', 'This season I had 11 sacks and 19 tackles for loss.', ['Sacks', 'Tackles for loss', '40-yard dash', 'Bench press']],
  [/linebacker|^lb/i, '112 tackles, 4.6 speed', 'This season I had 112 tackles and 14 for loss.', ['Tackles', 'Tackles for loss', '40-yard dash', 'Squat']],
  [/corner|safety|back|^cb|^db/i, '6 interceptions, 4.5 speed', 'This season I had 6 interceptions and allowed two touchdowns.', ['Interceptions', 'Pass breakups', '40-yard dash', 'Vertical jump']]
];
const positionHints = p => { const [, proof, season, metrics] = POSITIONS.find(x => x[0].test(p || '')) || [0, 'Your best number in a few words', 'This season I...', ['40-yard dash', 'Bench press', 'Vertical jump']]; return { proof, season, metrics }; };

/* Earlier releases' wording, by fingerprint, so cadences still using it can be offered the new one. */
const fingerprint = s => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const OLD_STEPS = { 1969438196: [0, 0], 3846312976: [0, 1], 2603997981: [0, 2], 466713643: [0, 3], 1382973654: [0, 4], 3026333106: [1, 0], 337044440: [1, 1], 894423142: [1, 2], 638165232: [2, 0], 282097778: [2, 1], 3070010344: [2, 2], 3574616854: [0, 0], 1297442690: [0, 3], 3019338448: [1, 0], 2603629448: [1, 1], 1390473329: [2, 0], 3250730727: [2, 2] };
const OLD_SUBJECTS = ["{{grad_year}} {{position}} interested in {{school}} - {{full_name}}","","Call the football office","Follow the coach and program","New film - {{full_name}}, {{grad_year}} {{position}}","Short check-in call","Attending your camp - {{full_name}}, {{grad_year}} {{position}}","Write down what you worked on at camp","{{proof}}","Connect on LinkedIn","LinkedIn message","New film: {{proof}}","At your camp: {{proof}}"];
const oldSteps = cadence => cadence.steps.filter(s => OLD_STEPS[fingerprint(s.body || '')]);
const refreshStep = s => { const at = OLD_STEPS[fingerprint(s.body || '')]; if (!at) return s; const { subject, body } = TEMPLATES[at[0]].steps[at[1]]; return { ...s, subject: OLD_SUBJECTS.includes(s.subject) ? subject : s.subject, body }; };

/* Every school, person and address here is invented. example.edu can't receive mail. */
function sampleData(uid, today, addDays) {
  const profile = { demo: true, name: 'Jordan Avery', sport: 'Football', position: 'Kicker', grad_year: '2028', high_school: 'Cedar Ridge High School', hometown: 'Ocala, FL', height: "5'11\"", weight: '175 lbs', gpa: '3.7', email: 'jordan@example.com', phone: '555-0142',
    proof: '11/13 on FGs, long of 48', season_line: 'This season I was 11/13 on field goals and perfect inside 40.',
    bio: 'Two-year varsity starter on field goals and kickoffs. I also play soccer and plan to study business.',
    metrics: [{ label: 'Longest field goal', value: '48 yards' }, { label: 'Kickoff average', value: '62 yards' }, { label: 'Hang time', value: '3.8 seconds' }, { label: '40-yard dash', value: '4.9' }],
    films: [{ label: 'Junior season highlights', url: 'https://example.com/jordan-avery-film' }] };
  const raw = [
    ['Harlow State', 'FCS', 'Coastal Plains', 'FL', 'Marcus Bell', 'Special Teams Coordinator', 'I saw your starting kicker is a senior this fall.'],
    ['Harlow State', 'FCS', 'Coastal Plains', 'FL', 'Dana Whitfield', 'Director of Recruiting', ''],
    ['Tamarack University', 'FBS', 'Great Basin', 'UT', 'Chris Okafor', 'Special Teams Coordinator / Tight Ends', 'I saw you are losing your kickoff specialist to the portal.'],
    ['Port Ellery College', 'D3', 'Harbor', 'MA', 'Sam Lindqvist', 'Head Coach', ''],
    ['Northvale Tech', 'D2', 'Iron Valley', 'PA', 'Terry Mason Jr.', 'Special Teams / Running Backs', 'I saw your kicker graduates the spring before I would get there.'],
    ['Sable Creek University', 'FCS', 'Coastal Plains', 'GA', 'Robin Castellano', 'Kicking Specialists Coach', ''],
    ['Westbrook A&T', 'FBS', 'Great Basin', 'NV', 'Lee Donnelly', 'Assistant Special Teams Coach', ''],
    ['Quarry Hill College', 'D3', 'Harbor', 'NY', 'Alex Prentiss', 'Special Teams Coordinator', 'I saw you only carried one kicker last season.'] ];
  const coaches = raw.map(([school, division, conference, state, coach_name, title, why]) => ({ id: uid(), demo: true, sport: 'Football', school, division, conference, state, coach_name, title, why,
    email: `${coach_name.replace(/ Jr\.$/, '').toLowerCase().replace(/\W+/g, '.')}@example.edu`, collected_on: today }));
  coaches.forEach((c, i) => { c.email_status = i === 0 || i === 5 ? 'guessed' : 'posted'; if (c.email_status === 'guessed') c.email_note = 'Follows first.last, used by 5 of 6 listed emails'; });
  Object.assign(coaches[7], { email: 'football@example.edu', email_status: 'shared' });
  coaches[3].stage = 'talking';
  const cadence = { ...copyTemplate(TEMPLATES[0], uid), demo: true }, s = cadence.steps;
  const sent = (i, ago) => ({ stepId: s[i].id, day: s[i].day, type: s[i].type, on: addDays(today, -ago), subject: s[i].subject || 'Follow-up', body: '' });
  const enr = (c, start, done, status = 'active') => ({ id: uid(), demo: true, coachId: coaches[c].id, cadenceId: cadence.id, start: addDays(today, start), status, done });
  return { profile, coaches, cadence, enrollments: [enr(0, 0, []), enr(1, 0, []), enr(2, -4, [sent(0, 4)]), enr(4, -6, [sent(0, 6), sent(1, 3)]), enr(3, -9, [sent(0, 9), sent(1, 6)], 'replied'), enr(5, 2, [])] };
}
const copyTemplate = (t, uid) => ({ id: uid(), name: t.name, steps: t.steps.map(s => ({ ...s, id: uid() })) });
