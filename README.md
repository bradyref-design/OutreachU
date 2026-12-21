# OutreachU

OutreachU helps high school athletes run structured outreach to college coaches: a profile, a coach list, cadences (planned sequences of emails and calls) and a page showing who to contact today.

## What is here

- `app/` is the app itself: plain web pages with no build step.
  - `js/logic.js`: cadence timing, personalization and CSV import. No screen code, and covered by tests.
  - `js/store.js`: the only file that knows where data is saved. Change this one to move to a real server.
  - `js/templates.js`: starter cadences and made-up sample data.
  - `js/app.js`: the screens.
- `tests/` checks the rules in `logic.js`.
- `collector/` is where the coach email collector goes. It hands coaches to the app as a CSV file.

## Coach list format

`school, division, conference, state, sport, coach_name, title, email, source_url, collected_on, email_status, email_note`

`email_note` is optional text saying what a guessed or shared address is based on. `email_status` is optional: `posted`, `guessed`, `shared` or `none`. The app also writes `confirmed` (the coach replied) and `bounced`. A guess never replaces a posted address, and a guess that bounced does not come back on the next import.

Importing the same list again updates coaches and never overwrites notes, stage or "why this school".

## Running it

`npm start` opens it at http://localhost:8080 and saves in that browser. `npm test` runs the checks (Node 22 or later).

When the app is published as a Claude artifact, each signed-in person gets their own private workspace.

## Not built yet

Sending from inside the app and tracking opens (messages are sent from the athlete's own Gmail today), separate sign-in for families, read-only parent access, and payments.
