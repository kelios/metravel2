"""The service's prompt form for the training sets of circle v10/v11 (#3294, #3358).

`assistant_prompt.py` mirrors the prompt of the first assistant: system message, cards of three lines at most
(head, fragment) and the question. The service `/ai/ask` sends more: a third card line «Почему подходит: …»
(#3289), the note «О месте из вопроса на сайте материала нет …» (#3289), the line «О посетителе: …» (#3354)
and three rules appended to the system message — page mode (#3290), help (#3293), visitor (#3354). A model
that has never seen these shapes copies the facts line into the answer, recites the visitor summary and
ends with a meaningless counter-question (diagnosis of 05.12.2026, README → «Кандидат v10»).

This module is the Python twin of scripts/ai-assist/prompt.ts and api/aiAssist/visitorContext.ts for what
the sets need; `__tests__/scripts/ai-train-service-form.test.ts` compares every function with the TypeScript
byte for byte, and the rule texts come from `scripts/ai-train/assistant_prompt_service.json` (a snapshot the
same test regenerates with UPDATE_ASSISTANT_PROMPT=1). Not a set.
"""
from __future__ import annotations

import json
import math
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path

from sets.assistant_prompt import QUESTION_MAX, SNIPPET_MAX, TITLE_MAX, sanitize_fragment, system_prompt

FIXTURE = Path(__file__).resolve().parent.parent / "assistant_prompt_service.json"
SOURCE_TYPE = {"travel": "Статья", "quest": "Квест", "help": "Справка"}
WHY_MAX = 160
PAGE_FRAGMENTS = 3
PAGE_FRAGMENT_CHARS = 400
# prompt.ts: 200 + AI_PAGE_FRAGMENTS * (AI_PAGE_FRAGMENT_CHARS + 4)
PAGE_SNIPPET_MAX = 200 + PAGE_FRAGMENTS * (PAGE_FRAGMENT_CHARS + 4)
# search.ts ASK_FRAGMENT_CHARS: the text fragment of a card on the service path (facts line comes before it)
FRAGMENT_CHARS = {"travel": 120, "quest": 60}
MONTHS_RU = ("январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь")

_fixture: dict | None = None


def fixture() -> dict:
    global _fixture
    if _fixture is None:
        _fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    return _fixture


def system_prompt_service(locale: str, page: bool = False, help: bool = False, visitor: bool = False) -> str:
    """buildSystemPrompt(locale, {page, help, visitor}): the base message and the rules in this order."""
    rules = fixture()["rules"]
    return system_prompt(locale) + (f"\n\n{rules['page']}" if page else "") + (f"\n\n{rules['help']}" if help else "") + (f"\n\n{rules['visitor']}" if visitor else "")


def snippet(text: str, max_chars: int) -> str:
    """search.ts snippet(): the text cut at a word boundary with «…» (the fragment of a service card)."""
    flat = re.sub(r"\s+", " ", text).strip()
    if len(flat) <= max_chars:
        return flat
    cut = flat[:max_chars]
    space = cut.rfind(" ")
    return (cut[:space] if space > max_chars / 2 else cut) + "…"


def format_sources_block(sources: list[dict]) -> str:
    """formatSourcesBlock(): head, fragment, and «Почему подходит: …» when the card carries `why`."""
    label = fixture()["why_label"]
    blocks = []
    for index, source in enumerate(sources, 1):
        head = f"[{index}] {SOURCE_TYPE[source['type']]} «{sanitize_fragment(source['title'], TITLE_MAX)}» — {source['url']}"
        body = sanitize_fragment(source.get("snippet"), PAGE_SNIPPET_MAX if source.get("group") == "page" else SNIPPET_MAX)
        why = sanitize_fragment(source.get("why"), WHY_MAX)
        blocks.append("\n".join(part for part in (head, body, f"{label}: {why}" if why else "") if part))
    return "\n\n".join(blocks)


def build_user_message(question: str, sources: list[dict], no_place: bool = False, visitor: str = "") -> str:
    """buildUserMessage(question, sources, {noPlace, visitor}); the hints are on (the product default)."""
    clean = sanitize_fragment(question, QUESTION_MAX)
    if not sources:
        return f"Материалы сайта: ничего не найдено.\n\nВопрос посетителя: {clean}"
    note = f"{fixture()['no_place_note']}\n\n" if no_place else ""
    block = f"{visitor}\n\n" if visitor else ""
    return f"Материалы сайта:\n{format_sources_block(sources)}\n\n{note}{block}Вопрос посетителя: {clean}"


def message_size(locale: str, question: str, sources: list[dict], answer: str, system: str | None = None, **options) -> int:
    return len(system or system_prompt_service(locale)) + len(build_user_message(question, sources, **options)) + len(answer)


# --- the visitor line (api/aiAssist/visitorContext.ts) -----------------------------------------------------------

VISITOR_LABEL = "О посетителе"
VISITOR_MAX_TOKENS = 120
VISITOR_CHARS_PER_TOKEN = 2.8
_MAX_TITLE, _MAX_PLACE, _MAX_COUNTRIES, _MAX_LISTED = 40, 32, 3, 2
_HIDDEN = re.compile(r"[^\S ]|\s")


def _strip_hidden(value) -> str:
    # JS: replace(/[\p{Cc}\p{Cf}]/gu, ' ') — control and format characters become spaces
    return "".join(" " if unicodedata.category(ch) in ("Cc", "Cf") else ch for ch in str(value if value is not None else ""))


def estimate_tokens(text) -> int:
    return math.ceil(len(str(text if text is not None else "")) / VISITOR_CHARS_PER_TOKEN)


def clean_visitor_text(value, max_length: int) -> str:
    text = _strip_hidden(value)
    text = re.sub(r"https?://\S+", " ", text, flags=re.I)
    text = re.sub(r"[«»\[\]()<>]", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= max_length:
        return text
    cut = text[:max_length]
    at_word = re.sub(r"\s+\S*$", "", cut)
    chosen = at_word if len(at_word) >= max_length / 2 else cut
    return re.sub(r"[\s,.:;—–-]+$", "", chosen) + "…"


def clean_visitor_name(value, max_length: int) -> str:
    return clean_visitor_text(re.sub(r"[.:;!?…]+", " ", str(value if value is not None else "")), max_length)


def _month_of(iso) -> dict | None:
    match = re.match(r"^(\d{4})-(\d{2})-(\d{2})", str(iso if iso is not None else ""))
    if not match:
        return None
    year, month, day = (int(g) for g in match.groups())
    if not 1 <= month <= 12:
        return None
    try:
        time = datetime(year, month, day, tzinfo=timezone.utc).timestamp() * 1000
    except ValueError:
        return None
    return {"label": f"{MONTHS_RU[month - 1]} {year}", "time": time}


_DAY_MS = 86_400_000


def upcoming_trips(trips: list[dict], now: datetime) -> list[dict]:
    rows = [(trip, _month_of(trip.get("start")), _month_of(trip.get("end") or trip.get("start"))) for trip in trips]
    keep = [(trip, start, end) for trip, start, end in rows if start and end and end["time"] >= now.timestamp() * 1000 - _DAY_MS]
    return [trip for trip, _, _ in sorted(keep, key=lambda row: row[1]["time"])]


def has_visitor_data(context: dict | None) -> bool:
    return bool(context and (context["own"]["count"] > 0 or context["visited"] or context["wishlist"] or context["planned"] or context["favorites"] or context["trips"]))


def format_visitor_block(context: dict | None, now: datetime, max_tokens: int = VISITOR_MAX_TOKENS) -> str:
    """formatVisitorBlock(): «О посетителе: Статей на сайте: 5 (Польша). Хочет посетить: «…». …»."""
    if not has_visitor_data(context):
        return ""
    shown: set = set()
    month_start = datetime(now.year, now.month, 1, tzinfo=timezone.utc).timestamp() * 1000

    def fresh(places):
        return [p for p in places if p["id"] not in shown]

    def quoted(place):
        return f"«{clean_visitor_text(place['title'], _MAX_TITLE)}»"

    def with_date(place):
        month = _month_of(place.get("date"))
        return f"{quoted(place)} ({month['label']})" if month and month["time"] >= month_start else quoted(place)

    def list_variants(label, places, render=quoted):
        named = [p for p in places if clean_visitor_text(p["title"], _MAX_TITLE)]
        if not named:
            return []
        more = lambda n: f" и ещё {len(named) - n}" if len(named) > n else ""  # noqa: E731
        variants = [f"{label}: {', '.join(render(p) for p in named[:n])}{more(n)}" for n in (_MAX_LISTED, 1) if n <= len(named)]
        return [*variants, f"{label}: материалов — {len(named)}"]

    countries = [c for c in (clean_visitor_name(c, _MAX_PLACE) for c in context["own"]["countries"]) if c][:_MAX_COUNTRIES]
    trips = [{"place": clean_visitor_name(t["place"], _MAX_PLACE), "month": _month_of(t.get("start"))} for t in upcoming_trips(context["trips"], now)]
    trips = [t for t in trips if t["place"]]

    def trip_text(count):
        return ", ".join(f"{t['place']} ({t['month']['label']})" if t["month"] else t["place"] for t in trips[:count])

    def listed(segment):
        return max(0, len(segment) - 2)

    def last(segment):
        return max(0, len(segment) - 1)

    def own_variants():
        if context["own"]["count"] <= 0:
            return []
        count = context["own"]["count"]
        return [*([f"Статей на сайте: {count} ({', '.join(countries)})"] if countries else []), f"Статей на сайте: {count}"]

    def trip_variants():
        if not trips:
            return []
        return list(dict.fromkeys([f"Ближайшие поездки: {trip_text(_MAX_LISTED)}", f"Ближайшие поездки: {trip_text(1)}"]))

    parts = [
        {"variants": own_variants, "compact": lambda s: 0},
        {"variants": lambda: list_variants("Хочет посетить", fresh(context["wishlist"])), "places": context["wishlist"], "compact": listed},
        {"variants": lambda: list_variants("Запланировано", fresh(context["planned"]), with_date), "places": context["planned"], "compact": listed},
        {"variants": trip_variants, "compact": last},
        {"variants": lambda: list_variants("В избранном", fresh(context["favorites"])), "places": context["favorites"], "compact": listed},
        {"variants": lambda: list_variants("Уже посещено", fresh(context["visited"])), "places": context["visited"], "compact": listed},
    ]

    def line_of(segments):
        return f"{VISITOR_LABEL}: {'. '.join(segments)}."

    def fits(segments):
        return estimate_tokens(line_of(segments)) <= max_tokens

    chosen: list[dict] = []

    def current():
        return [entry["variants"][entry["index"]] for entry in chosen]

    for part in parts:
        variants = part["variants"]()
        start = part["compact"](variants)
        index = next((i for i, variant in enumerate(variants) if i >= start and fits([*current(), variant])), -1)
        if index < 0:
            continue
        chosen.append({"variants": variants, "index": index})
        for place in part.get("places", []):
            shown.add(place["id"])
    for position, entry in enumerate(chosen):
        while entry["index"] > 0:
            wider = current()
            wider[position] = entry["variants"][entry["index"] - 1]
            if not fits(wider):
                break
            entry["index"] -= 1
    return line_of(current()) if chosen else ""
