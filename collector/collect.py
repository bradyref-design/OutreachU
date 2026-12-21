#!/usr/bin/env python3
"""Collect publicly listed coaching staff contacts from athletics websites.

Usage: python3 collect.py schools.csv contacts.csv

Rules it follows:
- checks each site's robots.txt before every page, and skips what it disallows
- reads only schools marked "ok" in the terms column of schools.csv, meaning a
  person has checked that the site's terms of use allow it
- waits between requests to the same site (5 seconds, or longer if robots.txt asks)
- labels every email in the email_status column:
    posted   the site shows this address for this person
    guessed  built from the pattern of listed addresses at the same school;
             nobody has confirmed that it exists, so it may bounce
    shared   an office inbox, not the person's own address
    none     nothing listed and no clear pattern to guess from
  email_note says what a guess or shared address is based on
- never decodes addresses that a site has deliberately hidden from automated tools
"""
import collections
import concurrent.futures
import csv
import datetime
import re
import sys
import time
import unicodedata
import urllib.robotparser
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

AGENT = "CoachContactCollector/0.1"
DELAY = 5
MAX_PROFILES = 60
FIELDS = ["school", "division", "conference", "state", "sport", "coach_name",
          "title", "email", "source_url", "collected_on", "email_status", "email_note"]
EMAIL = re.compile(r"[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PROFILE = re.compile(r"/(?:staff-directory|roster/(?:coaches|staff))/[^/]+/\d+/?$|/staff/[^/?#]+/?$|(?:staff|coaches)\.aspx\?(?:staff|rc)=\d+")
TITLE = re.compile(r"coach|coordinator|director|analyst|assistant|manager|recruit|"
                   r"operations|quality control|specialist|chief|strength|personnel", re.I)


# Staff who are not part of coaching or recruiting players
NOT_COACHING = re.compile(r"trainer|training intern|therap|medicine|nutrition|dietitian|graphic|design|creative|content|"
                          r"photograph|social media|sport science|executive assistant|"
                          r"administrative (?:assistant|support)|equipment|video|communications", re.I)
SHARED = re.compile(r"^(?:info|tickets?|athletics?|support|contact|webmaster|compliance|media|help|football|recruiting)[^@]*@", re.I)


OFFICE = re.compile(r"^(?:[a-z]*football|recruiting|fbrecruiting|athletics?|info)@", re.I)
MIN_MATCHES = 3     # listed addresses that must share a pattern before guessing
MIN_SHARE = 0.75    # and the share of that school's listed addresses they must be
PATTERNS = {
    "first.last": lambda f, l: f"{f}.{l}",
    "firstlast": lambda f, l: f + l,
    "first_last": lambda f, l: f"{f}_{l}",
    "flast": lambda f, l: f[0] + l,
    "f.last": lambda f, l: f"{f[0]}.{l}",
    "lastf": lambda f, l: l + f[0],
    "last": lambda f, l: l,
    "first": lambda f, l: f,
}


class Site:
    """Polite fetcher: one robots.txt and one request clock per host."""

    def __init__(self):
        self.session = requests.Session()
        self.session.headers["User-Agent"] = AGENT
        self.robots = {}
        self.last = {}

    def _request(self, url, delay):
        host = urlsplit(url).netloc
        wait = self.last.get(host, 0) + delay - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        try:
            return self.session.get(url, timeout=30)
        finally:
            self.last[host] = time.monotonic()

    def rules(self, url):
        parts = urlsplit(url)
        if parts.netloc not in self.robots:
            rp = urllib.robotparser.RobotFileParser()
            r = self._request(f"{parts.scheme}://{parts.netloc}/robots.txt", DELAY)
            if r.status_code == 200:
                rp.parse(r.text.splitlines())
            elif 400 <= r.status_code < 500 and r.status_code not in (401, 403, 429):
                rp.allow_all = True
            else:
                rp.disallow_all = True
            self.robots[parts.netloc] = rp
        return self.robots[parts.netloc]

    def get(self, url):
        rp = self.rules(url)
        if not rp.can_fetch(AGENT, url):
            raise PermissionError("robots.txt does not allow this page")
        # crawl_delay needs parsed rules; it returns None when there are none
        r = self._request(url, max(DELAY, float(rp.crawl_delay(AGENT) or 0)))
        r.raise_for_status()
        final = r.url
        if urlsplit(final).netloc != urlsplit(url).netloc and not self.rules(final).can_fetch(AGENT, final):
            raise PermissionError("robots.txt does not allow the redirected page")
        return final, r.text


def clean(text):
    return re.sub(r"\s+", " ", text or "").strip()


def emails_in(node):
    found = []
    for a in node.select('a[href^="mailto:" i]'):
        found += EMAIL.findall(a["href"].split(":", 1)[1].split("?")[0])
    found += EMAIL.findall(node.get_text(" "))
    return list(dict.fromkeys(e.lower() for e in found))


def parse_list(html, base):
    """People on a staff page: [{name, title, email, profile}]"""
    soup = BeautifulSoup(html, "lxml")
    for junk in soup(["script", "style", "nav", "footer"]):
        junk.decompose()
    people = {}
    for a in soup.find_all("a", href=True):
        url = urljoin(base, a["href"])
        name = clean(a.get_text(" "))
        if not PROFILE.search(url) or urlsplit(url).netloc != urlsplit(base).netloc:
            continue
        if not re.fullmatch(r"[^\d@|]{4,60}", name) or " " not in name:
            continue
        if re.search(r"\b(bio|profile|read more|view|full|fax|phone|number|office)\b", name, re.I):
            continue
        # widest enclosing block that still belongs to this one person
        block = a
        for parent in a.parents:
            links = {urljoin(base, x["href"]) for x in parent.find_all("a", href=True)}
            if parent.name in ("body", "html", "tbody", "table") or len([u for u in links if PROFILE.search(u)]) > 1:
                break
            block = parent
        texts = [clean(s) for s in block.stripped_strings]
        texts = [t for t in texts if t != name and 3 < len(t) < 160 and "@" not in t and not re.search(r"\d{3}", t)]
        title = next((t for t in texts if TITLE.search(t)), texts[0] if texts else "")
        mails = emails_in(block)
        person = people.setdefault(url, {"name": name, "title": "", "email": "", "profile": url})
        person["title"] = person["title"] or title
        if len(mails) == 1:
            person["email"] = person["email"] or mails[0]
    return list(people.values())


def profile_email(html, name):
    """The person's own email from their profile page, or '' if unclear."""
    soup = BeautifulSoup(html, "lxml")
    for junk in soup(["script", "style", "nav", "footer"]):
        junk.decompose()
    mails = [m for m in emails_in(soup) if not SHARED.match(m)]
    if len(mails) == 1:
        return mails[0]
    surname = re.sub(r"[^a-z]", "", re.sub(r"\b(jr|sr|ii|iii|iv)\b\.?", "", name.lower()).split()[-1])
    matches = [m for m in mails if surname in re.sub(r"[^a-z]", "", m.split("@")[0])]
    return matches[0] if len(matches) == 1 else ""


def name_parts(name):
    """(first, last) in plain lowercase letters, or None"""
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    words = [re.sub(r"[^a-z]", "", w) for w in plain.split()]
    words = [w for w in words if w and w not in ("jr", "sr", "ii", "iii", "iv")]
    return (words[0], words[-1]) if len(words) > 1 else None


def find_pattern(rows):
    """(pattern, domain, matches, listed) shared by the school's addresses, or None"""
    listed = [(name_parts(r["coach_name"]), *r["email"].split("@")) for r in rows if r["email"]]
    fits = collections.Counter((p, domain) for parts, local, domain in listed if parts
                               for p, build in PATTERNS.items() if build(*parts) == local)
    if not fits:
        return None
    (pattern, domain), n = fits.most_common(1)[0]
    if n < MIN_MATCHES or n / len(listed) < MIN_SHARE:
        return None
    return pattern, domain, n, len(listed)


def office_inbox(html):
    """The program's general address from anywhere on the page, or ''"""
    mails = [m for m in emails_in(BeautifulSoup(html, "lxml")) if OFFICE.match(m)]
    mails.sort(key=lambda m: not re.match(r"[a-z]*football@|.*recruiting@", m))
    return mails[0] if mails else ""


def is_own(name, email):
    """Whether the address is visibly built from this person's name"""
    parts = name_parts(name)
    return bool(parts) and email.split("@")[0] in {build(*parts) for build in PATTERNS.values()}


def label_emails(rows, office=""):
    """Fill gaps with labelled guesses or the office inbox. Rows are one school's."""
    counts = collections.Counter(r["email"] for r in rows if r["email"])
    for r in rows:
        r["email_status"], r["email_note"] = ("posted", "") if r["email"] else ("none", "")
        if r["email"] and not is_own(r["coach_name"], r["email"]) and (
                counts[r["email"]] > 1 or SHARED.match(r["email"])):
            owner = next((o["coach_name"] for o in rows if o["email"] == r["email"]
                          and is_own(o["coach_name"], o["email"])), None)
            r["email_status"] = "shared"
            r["email_note"] = f"{owner}'s address, listed for this person too" if owner else "Shared inbox listed for this person"
    personal = [r for r in rows if r["email_status"] == "posted"]
    found = find_pattern(personal)
    guesses = {}
    if found:
        pattern, domain, n, total = found
        for i, r in enumerate(rows):
            parts = name_parts(r["coach_name"])
            if r["email_status"] == "none" and parts:
                guesses[i] = f"{PATTERNS[pattern](*parts)}@{domain}"
    clash = collections.Counter(guesses.values()) + counts
    for i, r in enumerate(rows):
        if r["email_status"] != "none":
            continue
        if i in guesses and clash[guesses[i]] == 1:
            r.update(email=guesses[i], email_status="guessed",
                     email_note=f"Unconfirmed, may bounce. Follows {pattern}, used by {n} of {total} listed emails")
        elif office:
            r.update(email=office, email_status="shared", email_note="General inbox shown on the staff page")
    return rows


def collect(row, site):
    url, html = site.get(row["url"])
    people = [p for p in parse_list(html, url) if not NOT_COACHING.search(p["title"])]
    if not people:
        print("  no staff recognised on this page", file=sys.stderr)
    out = []
    for n, p in enumerate(people):
        source = url
        if not p["email"] and n < MAX_PROFILES:
            try:
                source, page = site.get(p["profile"])
                p["email"] = profile_email(page, p["name"])
            except (requests.RequestException, PermissionError) as e:
                print(f"  {p['name']}: {e}", file=sys.stderr)
                source = url
        out.append({**{k: row[k] for k in FIELDS[:5]}, "coach_name": p["name"],
                    "title": p["title"], "email": p["email"], "source_url": source,
                    "collected_on": datetime.date.today().isoformat()})
    return label_emails(out, office_inbox(html))


def collect_site(schools):
    """Collect schools that share one website, one at a time."""
    site, rows, failed = Site(), [], 0
    for row in schools:
        try:
            if row.get("terms") != "ok":
                raise PermissionError("site terms not cleared")
            got = collect(row, site)
        except (requests.RequestException, PermissionError) as e:
            print(f"{row['school']}: skipped, {e}", file=sys.stderr)
            failed += 1
            continue
        tally = collections.Counter(r["email_status"] for r in got)
        print(f"{row['school']}: {len(got)} people, {dict(tally)}", file=sys.stderr)
        rows += got
    return rows, failed


def main(src, dst):
    sites, rows, failed = {}, [], 0
    with open(src, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            sites.setdefault(urlsplit(row["url"]).netloc, []).append(row)
    # different websites in parallel; each site still gets one slow request at a time
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for got, skipped in pool.map(collect_site, sites.values()):
            rows += got
            failed += skipped
    if not rows:
        sys.exit("Nothing collected; no file written.")
    with open(dst, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, FIELDS)
        w.writeheader()
        w.writerows(rows)
    print(f"Wrote {len(rows)} contacts to {dst}; {failed} schools skipped", file=sys.stderr)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
