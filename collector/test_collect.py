"""Parser tests using made-up people on example.edu pages."""
from collect import label_emails, office_inbox, parse_list, profile_email

BASE = "https://example.edu/sports/football/coaches"
PAGE = """<nav><a href="/staff-directory/nav-person/9">Nav Person</a></nav><table>
<tr><th><a href="/staff-directory/pat-doe/1">Pat Doe</a></th><td>Special Teams Coordinator</td><td><a href="mailto:PDoe@example.edu">Email</a></td></tr>
<tr><th><a href="/staff-directory/sam-roe/2">Sam Roe</a></th><td>Head Coach</td><td></td></tr></table>"""


def test_list():
    a, b = parse_list(PAGE, BASE)
    assert (a["name"], a["title"], a["email"]) == ("Pat Doe", "Special Teams Coordinator", "pdoe@example.edu")
    assert (b["name"], b["title"], b["email"]) == ("Sam Roe", "Head Coach", "")


def test_card_with_image_link():
    html = """<ul><li><a href="/sports/football/roster/coaches/pat-doe/1"><img></a>
    <div><a href="/sports/football/roster/coaches/pat-doe/1">Pat Doe</a><p>Kicking Coach</p></div></li>
    <li><a href="/sports/football/roster/coaches/sam-roe/2">Sam Roe</a><p>Head Coach</p></li></ul>"""
    assert [(p["name"], p["title"]) for p in parse_list(html, BASE)] == [("Pat Doe", "Kicking Coach"), ("Sam Roe", "Head Coach")]


def test_profile():
    assert profile_email("<p>sroe@example.edu</p>", "Sam Roe") == "sroe@example.edu"
    assert profile_email("<p>tickets@example.edu info@example.edu</p>", "Sam Roe") == ""
    assert profile_email("<p>sroe@example.edu info@example.edu</p>", "Sam Roe Jr.") == "sroe@example.edu"
    assert profile_email('<span class="__cf_email__" data-cfemail="ab">[email protected]</span>', "Sam Roe") == ""


def test_slug_profile_and_plain_title():
    html = """<table><tr><td><a href="/staff/pat-doe">Pat Doe</a></td><td>Quarterbacks</td><td>205-555-0100</td></tr>
    <tr><td><a href="/staff/fax-number">Fax Number</a></td></tr>
    <tr><td><a href="/staff/sam-roe">Sam Roe</a></td><td>205-555-0101</td></tr></table>"""
    assert [(p["name"], p["title"]) for p in parse_list(html, BASE)] == [("Pat Doe", "Quarterbacks"), ("Sam Roe", "")]


def test_shared_inbox_is_not_a_person():
    assert profile_email("<p>football@example.edu</p>", "Sam Roe") == ""


def rows(*pairs):
    return [{"coach_name": n, "email": e} for n, e in pairs]


def test_guesses_only_from_a_clear_pattern():
    known = [("Pat Doe", "pdoe@example.edu"), ("Sam Roe", "sroe@example.edu"), ("Lee Poe Jr.", "lpoe@example.edu")]
    out = label_emails(rows(*known, ("José O'Neil III", "")))
    assert (out[3]["email"], out[3]["email_status"]) == ("joneil@example.edu", "guessed")
    assert [r["email_status"] for r in out[:3]] == ["posted"] * 3
    assert label_emails(rows(*known[:2], ("Al Fox", "")))[2]["email_status"] == "none"
    ids = [("Pat Doe", "pxd12@example.edu"), ("Sam Roe", "sar98@example.edu"), ("Lee Poe", "lpoe@example.edu")]
    assert label_emails(rows(*ids, ("Al Fox", "")))[3]["email"] == ""


def test_colliding_guesses_are_dropped():
    known = [("Pat Doe", "pdoe@example.edu"), ("Sam Roe", "sroe@example.edu"), ("Lee Poe", "lpoe@example.edu")]
    out = label_emails(rows(*known, ("Steve Roe", ""), ("Al Fox", ""), ("Ann Fox", "")))
    assert [r["email_status"] for r in out[3:]] == ["none"] * 3


def test_shared_inbox():
    assert office_inbox("<footer>tickets@example.edu football@example.edu</footer>") == "football@example.edu"
    out = label_emails(rows(("Pat Doe", ""), ("Sam Roe", "")), "football@example.edu")
    assert {r["email_status"] for r in out} == {"shared"}
    same = label_emails(rows(("Pat Doe", "staff@example.edu"), ("Sam Roe", "staff@example.edu")))
    assert {r["email_status"] for r in same} == {"shared"}


def test_assistants_address_on_the_head_coach():
    out = label_emails(rows(("Pat Doe", "sam.roe@example.edu"), ("Sam Roe", "sam.roe@example.edu")))
    assert [r["email_status"] for r in out] == ["shared", "posted"]
    assert out[0]["email_note"].startswith("Sam Roe's address")
