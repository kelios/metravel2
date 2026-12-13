"""Writes city_names.json: the names of the catalogue cities in RU/BE/UK/PL/EN for the questions of edition 10 and `rag_visitor`.

Source: the site's own quest translations (`<AI_HOME>/data/sources/site_translations/quests.jsonl`, `city.name_localized` per
content_locale — the names the site itself shows, so the same strings a visitor sees). A city is kept only when all five names
exist, carry the script of their language (BE/UK Cyrillic, PL/EN Latin) and the name is a plain one (no brackets, no «д.»/«с.»
village prefixes). A city without a trustworthy name in a language gets no question in that language (`city_name` → None).
Usage: python3 -I scripts/ai-train/build_city_names.py [AI_HOME]
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

LANGS = ("ru", "be", "uk", "pl", "en")
CYR = re.compile(r"^[А-Яа-яЁёІіЇїЄєЎўҐґ' .\-]+$")
LAT = re.compile(r"^[A-Za-zÀ-ž' .\-]+$")
VILLAGE = re.compile(r"^(?:д|в|с|п|г|аг|гп|дер|вёска|вул)\.?\s|[()]|\bрайон|\bрэйон|\bobwód|\bdistrict", re.I)


def build(home: Path) -> dict[str, dict[str, str]]:
    names: dict[str, dict[str, str]] = {}
    for line in (home / "data" / "sources" / "site_translations" / "quests.jsonl").open(encoding="utf-8"):
        row = json.loads(line)
        value = ((row.get("city") or {}).get("name_localized") or "").strip()
        if value and row.get("city_alias"):
            names.setdefault(row["city_alias"], {})[row["content_locale"]] = value
    ok = {}
    for alias, by in sorted(names.items()):
        if not all(by.get(l) for l in LANGS) or any(VILLAGE.search(by[l]) for l in LANGS):
            continue
        if not (CYR.match(by["ru"]) and CYR.match(by["be"]) and CYR.match(by["uk"]) and LAT.match(by["pl"]) and LAT.match(by["en"])):
            continue
        ok[alias] = {l: by[l] for l in LANGS}
    return ok


if __name__ == "__main__":
    home = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.home() / "metravel-ai"
    table = build(home)
    out = Path(__file__).resolve().parent / "city_names.json"
    out.write_text(json.dumps(table, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"{len(table)} cities -> {out}")
