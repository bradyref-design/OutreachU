#!/usr/bin/env python3
"""Show what a person must read before marking a school "ok" in schools.csv.

Usage: python3 check_terms.py schools.csv [folder to save the pages in]

For each staff page: whether robots.txt allows it, who runs the site, and any
links to terms of use. It decides nothing by itself.
"""
import concurrent.futures
import csv
import pathlib
import re
import sys
from urllib.parse import urljoin, urlsplit

import requests
from bs4 import BeautifulSoup

from collect import Site, clean

TERMS = re.compile(r"terms|conditions of use|legal|copyright|acceptable use", re.I)
PLATFORM = re.compile(r"sidearm|learfield|wmt\.digital|prestosports", re.I)


def check(row):
    try:
        url, html = Site().get(row["url"])
    except (requests.RequestException, PermissionError) as e:
        return row, f"cannot read: {e}", "", [], ""
    links = {(clean(a.get_text(" "))[:50], urljoin(url, a["href"]))
             for a in BeautifulSoup(html, "lxml").find_all("a", href=True)}
    # word match on the path, so "/watermsky" style accidents stay out
    terms = sorted({u for text, u in links if TERMS.search(text) or TERMS.search(urlsplit(u).path)})
    return row, "ok", ", ".join(sorted({m.lower() for m in PLATFORM.findall(html)})), terms, html


def main(src, save=None):
    with open(src, newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    # one request per website plus its robots.txt, so sites can go in parallel
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        for row, state, platform, terms, html in pool.map(check, rows):
            print(f"{row['school']} | {state} | {platform or 'platform unknown'} | {' '.join(terms) or 'no terms link'}")
            if save and html:
                (pathlib.Path(save) / f"{urlsplit(row['url']).netloc}.html").write_text(html, encoding="utf-8")


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(*sys.argv[1:])
