/* Run before a new coach list goes live:
     node tools/check-coaches.js new.csv app/data/coaches.csv
   Stops the update if the list looks broken, for example because a school's site was down. */
const fs = require('fs'), path = require('path'), OU = require(path.join(__dirname, '../app/js/logic.js'));
const [next, prev] = process.argv.slice(2).map(f => OU.readDirectory(fs.readFileSync(f, 'utf8')));
if (!next) { console.error('usage: node tools/check-coaches.js new.csv [current.csv]'); process.exit(2); }
const active = l => l.filter(c => !c.gone), bySchool = l => active(l).reduce((m, c) => m.set(c.school, (m.get(c.school) || 0) + 1), new Map());
const problems = [];
if (!active(next).length) problems.push('no active coaches');
if (prev) {
  const now = bySchool(next), ids = new Set(next.map(c => c.id));
  for (const [school, n] of bySchool(prev)) if (n >= 5 && (now.get(school) || 0) < n / 2) problems.push(`${school} went from ${n} coaches to ${now.get(school) || 0}`);
  const lost = prev.filter(c => !ids.has(c.id)).length;
  if (lost > prev.length * 0.05) problems.push(`${lost} coach ids disappeared; people who leave should stay in the file with status "left"`);
}
console.log(`${active(next).length} active coaches at ${bySchool(next).size} schools, ${next.length - active(next).length} marked left`);
if (problems.length) { console.error('Do not update the app:\n- ' + problems.join('\n- ')); process.exit(1); }
