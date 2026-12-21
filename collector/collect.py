#!/usr/bin/env python3
"""Collect publicly listed coaching staff contacts from athletics websites.

Usage: python3 collect.py schools.csv contacts.csv

Rules it follows:
- checks each site's robots.txt before every page, and skips what it disallows
- reads only schools marked "ok" in the terms column of schools.csv, meaning a
  person has checked that the site's terms of use allow it
- waits between requests to the same site (5 seconds, or longer if robots.txt asks)
- records an email only when the page shows it; never guesses one, and never
  decodes addresses that a site has deliberately hidden from automated tools
"""
import collections
import csv
import datetime
import re
import sys
import time
import urllib.robotparser
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

AGENT = "CoachContactCollector/0.1"
DELAY = 5
MAX_PROFILES = 60
FIELDS = ["school", "division", "conference", "state", "sport", "coach_name",
          "title", "email", "source_url", "collected_on"]
EMAIL = re.compile(r"[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
PROFILE = re.compile(r"/(?:staff-directory|roster/(?:coaches|staff))/[^/]+/\d+/?$|/staff/[^/?#]+/?$|(?:staff|coaches)\.aspx\?(?:staff|rc)=\d+")
TITLE = re.compile(r"coach|coordinator|director|analyst|assistant|manager|recruit|"
                   r"operations|quality control|specialist|chief|strength|personnel", re.I)


# Staff who are not part of coaching or recruiting players
NOT_COACHING = re.compile(r"trainer|therap|medicine|nutrition|graphic|creative|content|"
                          r"administrative (?:assistant|support)|equipment|video|communications", re.I)
SHARED = re.compile(r"^(?:info|tickets?|athletics?|support|contact|webmaster|compliance|media|help|football|recruiting)[^@]*@", re.I)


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
        if re.search(r"\b(bio|profile|read more|view|full)\b", name, re.I):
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
    # an address found for several people is an office inbox, not theirs
    counts = collections.Counter(r["email"] for r in out)
    for r in out:
        if r["email"] and counts[r["email"]] > 1:
            r["email"] = ""
    return out


def main(src, dst):
    site, rows, failed = Site(), [], 0
    with open(src, newline="", encoding="utf-8") as f:
        schools = list(csv.DictReader(f))
    for row in schools:
        print(row["school"], file=sys.stderr)
        if row.get("terms") != "ok":
            print("  skipped: site terms not cleared", file=sys.stderr)
            failed += 1
            continue
        try:
            got = collect(row, site)
        except (requests.RequestException, PermissionError) as e:
            print(f"  skipped: {e}", file=sys.stderr)
            failed += 1
            continue
        print(f"  {len(got)} people, {sum(bool(r['email']) for r in got)} with email", file=sys.stderr)
        rows += got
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
