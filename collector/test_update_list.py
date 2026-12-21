"""List-merging tests using made-up people."""
from collect import FIELDS
from update_list import merge


def person(name, title="Coach", email="", school="Example U"):
    return {**dict.fromkeys(FIELDS, ""), "school": school, "sport": "Football",
            "coach_name": name, "title": title, "email": email}


START = [person("Pat Doe"), person("Sam Roe"), person("Lee Poe"), person("Al Fox", school="Other U")]


def test_changes_are_recorded_and_ids_are_stable():
    first, changes, _ = merge([], START, "2026-01-01")
    assert [c["change"] for c in changes] == ["joined"] * 4
    ids = {r["coach_name"]: r["coach_id"] for r in first}
    fresh = [person("Pat Doe", "Head Coach"), person("Sam Roe", email="s@example.edu"), person("Kit Moe")]
    second, changes, held = merge(first, fresh, "2026-01-08")
    assert {(c["coach_name"], c["change"]) for c in changes} == {
        ("Pat Doe", "title changed"), ("Sam Roe", "email changed"), ("Kit Moe", "joined"), ("Lee Poe", "left")}
    after = {r["coach_name"]: r for r in second}
    assert after["Pat Doe"]["coach_id"] == ids["Pat Doe"] and not held
    assert after["Lee Poe"]["status"] == "left"
    assert after["Al Fox"]["status"] == "active"  # school not in this collection
    assert merge(second, fresh, "2026-01-15")[1] == []
    assert merge(second, fresh + [person("Lee Poe")], "2026-01-15")[1][0]["change"] == "returned"


def test_half_empty_page_is_held_back():
    first, _, _ = merge([], START, "2026-01-01")
    second, changes, held = merge(first, [person("Pat Doe")], "2026-01-08")
    assert held == ["Example U"] and not changes and second == first


def test_same_name_twice():
    rows, _, _ = merge([], [person("Pat Doe", "A"), person("Pat Doe", "B")], "2026-01-01")
    assert len({r["coach_id"] for r in rows}) == 2
