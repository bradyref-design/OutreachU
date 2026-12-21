# OutreachU

OutreachU helps high school athletes run structured outreach to college coaches: a profile, a coach list, cadences (planned sequences of emails and calls) and a page showing who to contact today.

## What is here

- `app/` is the app itself: plain web pages with no build step.
  - `js/logic.js`: cadence timing, personalization and CSV import. No screen code, and covered by tests.
  - `js/store.js`: the only file that knows where data is saved. Change this one to move to a real server.
  - `js/templates.js`: starter cadences and made-up sample data.
  - `js/onepager.js`: the one-page PDF, built on the athlete's device with jsPDF (`vendor/`, MIT) and the Archivo font (`fonts/`, OFL).
  - `js/app.js`: the screens.
  - `data/coaches.csv`: made-up coaches in the directory's format. The live list is published to the app, not kept here.
- `tools/check-coaches.js` checks a new coach list before it goes live.
- `tests/` checks the rules in `logic.js`.
- `collector/` is where the coach email collector goes. It hands coaches to the app as a CSV file.

## Coach list format

`school, division, conference, state, sport, coach_name, title, email, source_url, collected_on, email_status, email_note`

`email_note` is optional text saying what a guessed or shared address is based on. `email_status` is optional: `posted`, `guessed`, `shared` or `none`. The app also writes `confirmed` (the coach replied) and `bounced`. A guess never replaces a posted address, and a guess that bounced does not come back on the next import.

## Refreshing the coach directory

The refresh replaces one file in the published app, `data/coaches.csv`, and nothing else. It has the columns above plus `coach_id` (one per person per school, never reused or changed) and `status` (`active` or `left`).

1. Write the full new list. People who leave stay in it as `left`. If a school's site couldn't be read, keep its previous rows.
2. Run `node tools/check-coaches.js new.csv previous.csv`, where `previous.csv` is the list now live. If it fails, stop and find out why.
3. Publish that one file to the app as `data/coaches.csv`. Do not commit it: this repository only holds made-up coaches, because real names and emails don't belong in public code.

Each athlete's notes, stage, cadences, bounced marks and corrected emails are saved separately and joined to the directory by `coach_id`, so a refresh can't erase them. If a coach in a running cadence is marked `left`, their messages go on hold and the athlete is told.

## Importing your own list

Importing the same list again updates coaches and never overwrites notes, stage or "why this school".

## Running it

`npm start` opens it at http://localhost:8080 and saves in that browser. `npm test` runs the checks (Node 22 or later).

When the app is published as a Claude artifact, each signed-in person gets their own private workspace.

## Writing rules

`review()` in `logic.js` checks every message. Filler openers such as "hope this email finds you well", a missing or generic reason for the school, and a reason already used for another school hold the message. Length, vague subjects and missing numbers only get advice. The reason always comes from the athlete; the app never writes one.

## One-pager, signature and film picture

All three come from the profile and are saved by the athlete, never put online, because many athletes are minors. The athlete attaches the PDF and sets up the Gmail signature by hand.

## LinkedIn

The athlete sends LinkedIn requests and messages by hand. The app supplies the text and the reminder. The message comes up only after the athlete says the coach accepted, and waiting never holds up the other steps. Do not automate LinkedIn: its terms don't allow it.

## Not built yet

Sending from inside the app and tracking opens (messages are sent from the athlete's own Gmail today), separate sign-in for families, read-only parent access, and payments.
