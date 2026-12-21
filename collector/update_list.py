#!/usr/bin/env python3
"""Merge a fresh collection into the running coach list and record what changed.

Usage: python3 update_list.py fresh.csv contacts_folder

Writes in contacts_folder:
  coaches_current.csv      everyone, with a stable coach_id and status active/left
  history/YYYY-MM-DD.csv   a copy of the fresh collection, never overwritten
  changes.csv              one line per joined, left, title or email change

A school missing from the fresh file is left untouched. A school that suddenly
shows under half its known staff is also left alone, because that usually means
its page changed or failed to load, not that everyone left.
"""
import collections
import csv
import datetime
import hashlib
import pathlib
import shutil
import sys

from collect import FIELDS, name_parts

LIST_FIELDS = ["coach_id", "status", *FIELDS]
CHANGE_FIELDS = ["date", "coach_id", "school", "sport", "coach_name", "change", "before", "after"]


def coach_id(row):
    parts = name_parts(row["coach_name"])
    name = "-".join(parts) if parts else row["coach_name"].lower().strip()
    key = "|".join([row["school"].lower(), row["sport"].lower(), name])
    return hashlib.sha256(key.encode()).hexdigest()[:12]


def merge(current, fresh, today):
    """Return (new list, changes, schools held back)."""
    known = {r["coach_id"]: dict(r) for r in current}
    seen, changes, held = collections.defaultdict(dict), [], []
    for row in fresh:
        base = cid = coach_id(row)
        n = 1
        while cid in seen[row["school"], row["sport"]]:  # two people with one name
            n += 1
            cid = f"{base}-{n}"
        seen[row["school"], row["sport"]][cid] = {**row, "coach_id": cid, "status": "active"}

    def note(row, change, before="", after=""):
        changes.append({**{k: row[k] for k in ("coach_id", "school", "sport", "coach_name")},
                        "date": today, "change": change, "before": before, "after": after})

    for place, people in seen.items():
        before = {i: r for i, r in known.items()
                  if (r["school"], r["sport"]) == place and r["status"] == "active"}
        if before and len(people) < len(before) / 2:
            held.append(place[0])
            continue
        for cid, row in people.items():
            old = known.get(cid)
            if not old or old["status"] == "left":
                note(row, "returned" if old else "joined", "", row["title"])
            else:
                for field in ("title", "email"):
                    if old[field] != row[field]:
                        note(row, f"{field} changed", old[field], row[field])
            known[cid] = row
        for cid in before.keys() - people.keys():
            note(known[cid], "left", known[cid]["title"], "")
            known[cid]["status"] = "left"
    order = sorted(known.values(), key=lambda r: (r["school"], r["sport"], r["status"], r["coach_name"]))
    return order, changes, held


def read(path):
    if not path.exists():
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def write(path, fields, rows):
    tmp = path.with_suffix(".tmp")
    with open(tmp, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fields)
        w.writeheader()
        w.writerows(rows)
    tmp.replace(path)


def main(fresh_path, folder):
    folder, fresh_path = pathlib.Path(folder), pathlib.Path(fresh_path)
    today = datetime.date.today().isoformat()
    fresh = read(fresh_path)
    if not fresh:
        sys.exit("The fresh file is missing or empty; nothing changed.")
    rows, changes, held = merge(read(folder / "coaches_current.csv"), fresh, today)
    copy, n = folder / "history" / f"{today}.csv", 1
    copy.parent.mkdir(parents=True, exist_ok=True)
    while copy.exists():
        n += 1
        copy = copy.with_name(f"{today}-{n}.csv")
    shutil.copyfile(fresh_path, copy)
    write(folder / "changes.csv", CHANGE_FIELDS, read(folder / "changes.csv") + changes)
    write(folder / "coaches_current.csv", LIST_FIELDS, rows)
    print(f"{len(rows)} people; {dict(collections.Counter(c['change'] for c in changes))}")
    for school in held:
        print(f"Held back, check by hand: {school}")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
