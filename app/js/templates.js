/* Cadence templates people can copy, and the optional sample data. */
const TEMPLATES = [
  { name: 'First introduction', about: 'Four emails and a call over two weeks. A good first cadence for most schools.', steps: [
    { day: 1, type: 'email', subject: '{{grad_year}} {{position}} interested in {{school}} - {{full_name}}',
      body: "Coach {{coach_last_name}},\n\nMy name is {{full_name}} and I'm a {{grad_year}} {{position}} at {{high_school}} in {{hometown}}.\n\n{{why_school}}\n\nA little about me: {{height}}, {{weight}}, {{gpa}} GPA. {{top_numbers}}.\n\nHere is my film: {{film_link}}\n\nWhat do you look for in a {{position}} in the {{grad_year}} class?\n\nThank you for your time,\n{{full_name}}\n{{phone}}" },
    { day: 4, type: 'email', reply: true, subject: '', body: "Coach {{coach_last_name}},\n\nI wanted to follow up on my note from earlier this week. My film is here if it's helpful: {{film_link}}\n\nIs there anything else you'd like to see from me?\n\nThank you,\n{{full_name}}" },
    { day: 7, type: 'call', subject: 'Call the football office', body: "Hi, this is {{full_name}}, a {{grad_year}} {{position}} from {{high_school}}. I emailed Coach {{coach_last_name}} this week and wanted to introduce myself. Is there a good time to reach the coach, or a better person for {{position}} recruiting?" },
    { day: 10, type: 'email', reply: true, subject: '', body: "Coach {{coach_last_name}},\n\nAre you holding any camps or evaluation days where I could work in front of your staff? I would like to compete in person at {{school}}.\n\nThank you,\n{{full_name}}\n{{phone}}" },
    { day: 14, type: 'social', subject: 'Follow the coach and program', body: 'Follow Coach {{coach_last_name}} and the {{school}} program account. Leave a genuine comment on something recent if you have one.' } ] },
  { name: 'New film update', about: 'Three light touches for coaches who already know your name.', steps: [
    { day: 1, type: 'email', subject: 'New film - {{full_name}}, {{grad_year}} {{position}}', body: "Coach {{coach_last_name}},\n\nI have new film to share: {{film_link}}\n\nCurrent numbers: {{top_numbers}}.\n\n{{why_school}}\n\nI'd appreciate any feedback you have.\n\nThank you,\n{{full_name}}\n{{phone}}" },
    { day: 6, type: 'email', reply: true, subject: '', body: "Coach {{coach_last_name}},\n\nJust making sure my new film reached you: {{film_link}}\n\nWhat would you want to see me improve before next season?\n\nThank you,\n{{full_name}}" },
    { day: 12, type: 'call', subject: 'Short check-in call', body: 'Ask whether the coach had a chance to see the new film, and what the next step would be.' } ] },
  { name: 'Before and after a camp', about: 'Introduce yourself before you arrive and follow up while they remember you.', steps: [
    { day: 1, type: 'email', subject: 'Attending your camp - {{full_name}}, {{grad_year}} {{position}}', body: "Coach {{coach_last_name}},\n\nI'm registered for your upcoming camp and wanted to introduce myself first. I'm a {{grad_year}} {{position}} at {{high_school}}.\n\n{{why_school}}\n\nMy film: {{film_link}}\n\nI'm looking forward to working with your staff.\n\n{{full_name}}\n{{phone}}" },
    { day: 8, type: 'task', subject: 'Write down what you worked on at camp', body: 'Note one thing Coach {{coach_last_name}} told you. Use it in the thank-you email.' },
    { day: 9, type: 'email', reply: true, subject: '', body: "Coach {{coach_last_name}},\n\nThank you for having me at camp. I learned a lot from working with your staff.\n\nWhere do you see me on your {{grad_year}} board, and what should I work on next?\n\nThank you,\n{{full_name}}" } ] }
];

/* Every school, person and address here is invented. example.edu can't receive mail. */
function sampleData(uid, today, addDays) {
  const profile = { demo: true, name: 'Jordan Avery', sport: 'Football', position: 'Kicker', grad_year: '2028', high_school: 'Cedar Ridge High School', hometown: 'Ocala, FL', height: "5'11\"", weight: '175 lbs', gpa: '3.7', email: 'jordan@example.com', phone: '555-0142',
    bio: 'Two-year varsity starter on field goals and kickoffs. I also play soccer and plan to study business.',
    metrics: [{ label: 'Longest field goal', value: '48 yards' }, { label: 'Kickoff average', value: '62 yards' }, { label: 'Hang time', value: '3.8 seconds' }, { label: '40-yard dash', value: '4.9' }],
    films: [{ label: 'Junior season highlights', url: 'https://example.com/jordan-avery-film' }] };
  const raw = [
    ['Harlow State', 'FCS', 'Coastal Plains', 'FL', 'Marcus Bell', 'Special Teams Coordinator', 'Your specialists coach themselves on film every week, and that is how I like to train.'],
    ['Harlow State', 'FCS', 'Coastal Plains', 'FL', 'Dana Whitfield', 'Director of Recruiting', ''],
    ['Tamarack University', 'FBS', 'Great Basin', 'UT', 'Chris Okafor', 'Special Teams Coordinator / Tight Ends', 'I watched your spring game and liked how much time the kicking game got.'],
    ['Port Ellery College', 'D3', 'Harbor', 'MA', 'Sam Lindqvist', 'Head Coach', ''],
    ['Northvale Tech', 'D2', 'Iron Valley', 'PA', 'Terry Mason Jr.', 'Special Teams / Running Backs', 'Northvale has the business program I want, and your kicker graduates the year I arrive.'],
    ['Sable Creek University', 'FCS', 'Coastal Plains', 'GA', 'Robin Castellano', 'Kicking Specialists Coach', ''],
    ['Westbrook A&T', 'FBS', 'Great Basin', 'NV', 'Lee Donnelly', 'Assistant Special Teams Coach', ''],
    ['Quarry Hill College', 'D3', 'Harbor', 'NY', 'Alex Prentiss', 'Special Teams Coordinator', 'I want a small campus where I can also play club soccer.'] ];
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
