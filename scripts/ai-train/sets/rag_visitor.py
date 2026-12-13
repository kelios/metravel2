"""Set `rag_visitor` (#3358, mix v11): what the model needs once the prompt holds the visitor line, route lengths and
the «материала о месте нет» note — built over the same cards, in the service form (`sets/service_prompt.py`).

Kinds (RU/BE/UK/PL/EN, equal counts):
* visitor   — the line «О посетителе: …» and the visitor rule in the system message. (a) the line has nothing to do with the
              question: the answer is the ordinary list of the cards, the summary is not recited and its titles are not named
              or linked; (b) a question about the visitor's own saved places: the cards ARE those places, the answer names
              them (at most three) — the line itself still is not retold.
* length    — a question with a length bound over routes (article cards with «Длина: N км»): cards inside the bound carry
              «Почему подходит: N км» and are named with the length; a card without a length is never called suitable and no
              number is invented for it («длина в карточке не указана», lv121 of 05.12.2026); mixed prompts name the fitting
              ones first.
* none_fits — the prompt holds the note «О месте из вопроса на сайте материала нет …»: the answer says so in the answer
              language first and names the closest card (lv53, lv55: 6 of 6 turns without the admission).
Not built: the two-tier text (site, then «Ещё в мире»). The world cards never reach the model — the service sends them in the
`sources` event and the screen draws the block (`scripts/ai-assist/ask.ts`) — so a sample with world cards in the prompt would
teach a shape that does not exist (README → «Кандидат v10», diagnosis).
"""
from __future__ import annotations

import json
import random
import re
from collections import Counter
from pathlib import Path

from sets.assistant_prompt import norm_question
from sets.rag_answers import quest_card, travel_facts_line
from sets.rag_v10 import LANGS, city_name, Emitter, Held, card_of, cities, facts_of, link, prepare_cards, source
from sets.rag_answers import load_quest_titles
from sets.service_prompt import format_visitor_block, system_prompt_service
from sets.site import load_raw
from datetime import datetime, timezone

NAME = "rag_visitor"
LICENSE = "metravel.by own content (articles and quests by Julia and Sergey); answers assembled from card fields"
NOW = datetime(2026, 12, 6, 10, tzinfo=timezone.utc)
KM = {"ru": "км", "be": "км", "uk": "км", "pl": "km", "en": "km"}
LIST_HEAD = {"ru": "Вот что есть:", "be": "Вось што ёсць:", "uk": "Ось що є:", "pl": "Oto co jest:", "en": "Here is what there is:"}
SAVED_HEAD = {"ru": "Из сохранённого подойдёт:", "be": "З захаванага падыдзе:", "uk": "Із збереженого підійде:", "pl": "Z zapisanych pasuje:", "en": "From your saved places this fits:"}
VISITOR_ASK = {
    "ru": ("{city}: какие квесты есть?", "{city}: что пройти за вечер?"), "be": ("{city}: якія квэсты ёсць?",), "uk": ("{city}: які квести є?",),
    "pl": ("{city}: jakie są questy?",), "en": ("{city}: which quests are there?",),
}
SAVED_ASK = {
    "ru": "Что из моих закладок стоит взять на выходные?", "be": "Што з маіх закладак варта ўзяць на выходныя?", "uk": "Що з моїх закладок варто взяти на вихідні?",
    "pl": "Co z moich zakładek warto wybrać na weekend?", "en": "Which of my bookmarks should I take for the weekend?",
}
LENGTH_ASK = {
    "ru": "Маршрут не длиннее {b} км — что выбрать?", "be": "Маршрут не даўжэй за {b} км — што абраць?", "uk": "Маршрут не довший за {b} км — що обрати?",
    "pl": "Trasa nie dłuższa niż {b} km — co wybrać?", "en": "A route no longer than {b} km — what should I pick?",
}
LENGTH_HEAD = {"ru": "Подходит:", "be": "Падыходзіць:", "uk": "Підходить:", "pl": "Pasuje:", "en": "This fits:"}
LENGTH_UNKNOWN = {
    "ru": "В карточке [{t}]({u}) длина не указана, поэтому сказать, уложится ли она в {b} км, не могу.",
    "be": "У картцы [{t}]({u}) даўжыня не пазначана, таму сказаць, ці ўкладзецца яна ў {b} км, не магу.",
    "uk": "У картці [{t}]({u}) довжина не вказана, тому сказати, чи вкладається вона в {b} км, не можу.",
    "pl": "W karcie [{t}]({u}) nie podano długości, więc nie mogę powiedzieć, czy zmieści się w {b} km.",
    "en": "The card [{t}]({u}) does not state the length, so I cannot say whether it fits {b} km.",
}
LENGTH_OTHERS = {"ru": "Для [{t}]({u}) длина в карточке не указана.", "be": "Для [{t}]({u}) даўжыня ў картцы не пазначана.", "uk": "Для [{t}]({u}) довжина в картці не вказана.",
                 "pl": "Dla [{t}]({u}) długość w karcie nie jest podana.", "en": "For [{t}]({u}) the card does not state the length."}
NONE_ASK = {
    "ru": ("{p}: есть что-нибудь у вас?", "Хотим поехать: {p}. Что посоветуете?"), "be": ("{p}: ці ёсць у вас што-небудзь?",), "uk": ("{p}: чи є у вас щось?",),
    "pl": ("{p}: macie coś na ten temat?",), "en": ("{p}: do you have anything?",),
}
NONE_HEAD = {
    "ru": "На сайте пока нет материалов про «{p}». Ближайшее из найденного:", "be": "На сайце пакуль няма матэрыялаў пра «{p}». Бліжэйшае з знойдзенага:",
    "uk": "На сайті поки немає матеріалів про «{p}». Найближче із знайденого:", "pl": "W serwisie nie ma jeszcze materiałów o «{p}». Najbliższe z tego, co znaleziono:",
    "en": "The site has no material about «{p}» yet. The closest of what was found:",
}
ABSENT = (  # destinations the corpus does not cover; names in the five languages (nominative, quoted in the answer)
    ("Мальдивы", "Мальдывы", "Мальдіви", "Malediwy", "Maldives"), ("Перу", "Перу", "Перу", "Peru", "Peru"), ("Камбоджа", "Камбоджа", "Камбоджа", "Kambodża", "Cambodia"),
    ("Кения", "Кенія", "Кенія", "Kenia", "Kenya"), ("Монголия", "Манголія", "Монголія", "Mongolia", "Mongolia"), ("Новая Зеландия", "Новая Зеландыя", "Нова Зеландія", "Nowa Zelandia", "New Zealand"),
    ("Куба", "Куба", "Куба", "Kuba", "Cuba"), ("Марокко", "Марока", "Марокко", "Maroko", "Morocco"), ("Исландия", "Ісландыя", "Ісландія", "Islandia", "Iceland"),
    ("Аргентина", "Аргенціна", "Аргентина", "Argentyna", "Argentina"), ("Бразилия", "Бразілія", "Бразилія", "Brazylia", "Brazil"), ("Шри-Ланка", "Шры-Ланка", "Шрі-Ланка", "Sri Lanka", "Sri Lanka"),
)
KM_TITLE = re.compile(r"(?<![\w.,])(\d{1,3}(?:[.,]\d)?)\s*(?:км|km)(?![\w])", re.I)
ROUTE_WORDS = re.compile(r"маршрут|тропа|поход|trail|szlak|route|путь|way|камино|camino", re.I)


def place_stem(name: str) -> str:
    """Stem of the longest word of a place name («Новая Зеландия» → «зеланд»): a token prefix for Held.named."""
    word = max(norm_question(name).split(), key=len)
    return word[:max(4, len(word) - 2)]


def title_km(title: str) -> float | None:
    found = {float(m.replace(",", ".")) for m in KM_TITLE.findall(title)}
    return found.pop() if len(found) == 1 else None


def _km(value: float) -> str:
    """formatKm of sourceFacts.ts: whole from 20 km, one decimal below, no trailing «,0»."""
    rounded = float(int(value + 0.5)) if value >= 20 else int(value * 10 + 0.5) / 10
    return (str(int(rounded)) if rounded == int(rounded) else str(rounded)).replace(".", ",")


def build(ctx: dict, options: dict) -> list[dict]:
    rng = random.Random(f"{ctx['seed']}:{NAME}")
    out: list[dict] = []
    dropped: Counter = Counter()
    held = Held()
    emit = Emitter(out, dropped, held, set_name=NAME)
    travels_raw, quests_raw = load_raw(ctx["raw"])
    titles = load_quest_titles(ctx["sources"])
    travels, quests = prepare_cards(travels_raw, quests_raw, quest_card, travel_facts_line)
    per = int(options.get("per_city", 2))
    # the visitor question asks which quests a city has: a city is held when an evaluation case names it with quests or with the
    # conditions of `why` (lv59/lv138 «Питер…квест», ln06 «Jakie questy są w Gdańsku?», the BE/UK weekend questions)
    listed = cities(quests, held, "quests")
    pool = {a: cs for a, cs in cities(quests, held, "why").items() if a in listed}
    all_travels = [t for t in travels if t["title"]]
    # --- visitor ------------------------------------------------------------------------------------------------
    for alias, cs in pool.items():
        for lang in LANGS:
            place = city_name(alias, lang)
            if not place:
                continue
            for v in range(per):
                wish = rng.sample(all_travels, 3)
                ctxv = {"own": {"count": rng.randint(0, 6), "countries": ["Польша", "Беларусь"][:rng.randint(0, 2)], "ids": []},
                        "visited": [{"id": 1, "title": wish[0]["title"]}], "wishlist": [{"id": 2, "title": wish[1]["title"]}], "planned": [{"id": 3, "title": wish[2]["title"], "date": "2027-02-10"}],
                        "favorites": [], "trips": [{"place": rng.choice(("Вильнюс", "Гданьск", "Прага")), "start": "2027-03-04", "end": "2027-03-06"}] if v % 2 else []}
                line = format_visitor_block(ctxv, NOW)
                if not line:
                    continue
                own = [card_of(c, lang, titles) for c in rng.sample(cs, min(len(cs), rng.randint(2, 4)))]
                cards = own + [card_of(c, lang, titles) for c in rng.sample([c for c in quests if c["alias"] != alias], rng.randint(0, 2))]
                rng.shuffle(cards)
                picks = [c for c in cards if c["alias"] == alias][:3]
                question = rng.choice(VISITOR_ASK[lang]).format(city=place)
                answer = LIST_HEAD[lang] + "\n" + "\n".join(f"- {link(c)} — {facts_of(c, lang)}" for c in picks)
                emit("visitor", f"place:{alias}", lang, question, [source(c) for c in cards], answer, v, system=system_prompt_service(lang, visitor=True), visitor=line)
    saved = [t for t in all_travels if t.get("facts")]

    def weekend(t: dict) -> bool:
        # «на выходные» fits a card whose facts line says at most three days; a 10-day trek is saved but not named
        days = re.search(r"Дней: (\d+)", t["facts"])
        return bool(days) and int(days.group(1)) <= 3

    for lang in LANGS:
        for n in range(int(options.get("saved", 40))):
            mine = rng.sample(saved, rng.randint(1, 3))
            if any(held.named_pair(t["stems"]) for t in mine) or not any(weekend(t) for t in mine):
                continue
            others = rng.sample(saved, rng.randint(0, 2))
            cards = mine + [o for o in others if o not in mine]
            rng.shuffle(cards)
            ctxv = {"own": {"count": 0, "countries": [], "ids": []}, "visited": [], "wishlist": [{"id": i, "title": t["title"]} for i, t in enumerate(mine)],
                    "planned": [], "favorites": [], "trips": []}
            picks = [c for c in cards if c in mine and weekend(c)][:3]
            answer = SAVED_HEAD[lang] + "\n" + "\n".join(f"- {link(c)}" for c in picks)
            emit("visitor", f"saved:{mine[0]['url'].rsplit('/', 1)[-1]}", lang, SAVED_ASK[lang], [source(c) for c in cards], answer, n,
                 system=system_prompt_service(lang, visitor=True), visitor=format_visitor_block(ctxv, NOW))
    # --- length -------------------------------------------------------------------------------------------------
    raw_of = {f"https://metravel.by/travels/{t['slug']}": t for t in travels_raw if t.get("slug")}
    routes = [t for t in travels if ROUTE_WORDS.search(t["title"]) and not held.named_pair(t["stems"])]
    known = [{**t, "km": title_km(t["title"])} for t in routes if title_km(t["title"])]
    unknown = [t for t in routes if title_km(t["title"]) is None and not KM_TITLE.search(t["snippet"])]
    for lang in LANGS:
        for n in range(int(options.get("length", 60))):
            kind = ("fit", "unknown", "mixed")[n % 3]
            grid = [g for g in (12, 15, 25, 35, 45, 60, 80, 120, 150, 200, 250, 300) if str(g) not in held.numbers]
            anchor = rng.choice(known) if known else None
            # a bound at or above the anchor's length, so that the anchor fits (a bound under every length leaves nothing to name)
            b = rng.choice([g for g in grid if anchor and g >= anchor["km"]] or grid)
            fits = [t for t in known if t["km"] <= b]
            if kind != "unknown" and not fits:
                continue
            fit_cards = rng.sample(fits, min(len(fits), rng.randint(1, 2))) if kind != "unknown" else []
            far = rng.sample([t for t in known if t["km"] > b], min(1, len([t for t in known if t["km"] > b]))) if kind != "unknown" else []
            unk = rng.sample(unknown, 1 if kind != "fit" else 0)

            def snippet_of(t):
                km = t.get("km")
                return t["snippet"].replace(t["facts"], travel_facts_line({**raw_of[t["url"]], "distance_km": km}, facts=True) if km else t["facts"], 1)
            cards = [(t, f"{_km(t['km'])} км") for t in fit_cards] + [(t, "") for t in unk]
            cards = [({**t, "snippet": snippet_of(t)}, w) for t, w in cards]
            cards += [({**t, "snippet": snippet_of(t)}, "") for t in far]
            rng.shuffle(cards)
            shown_fit = [t for t, w in cards if w]
            shown_unk = [t for t, w in cards if not w and t.get("km") is None]
            lines = [f"- {link(t)} — {_km(t['km'])} {KM[lang]}" for t in shown_fit]
            if kind == "unknown":
                answer = LENGTH_UNKNOWN[lang].format(t=shown_unk[0]["title"][:60], u=shown_unk[0]["url"], b=b)
            else:
                answer = LENGTH_HEAD[lang] + "\n" + "\n".join(lines)
                if shown_unk:
                    answer += "\n" + LENGTH_OTHERS[lang].format(t=shown_unk[0]["title"][:60], u=shown_unk[0]["url"])
            first = (shown_fit or shown_unk)[0]
            emit("length", f"length:{first['url'].rsplit('/', 1)[-1]}", lang, LENGTH_ASK[lang].format(b=b), [source(t, w) for t, w in cards], answer, n)
    # --- none_fits ----------------------------------------------------------------------------------------------
    covered = " ".join(c["title"].lower() for c in quests + travels)
    for names in ABSENT:
        # held when an evaluation question names the place in any of the five languages (f34 asks about Cambodia in English)
        if names[0].lower()[:5] in covered or held.named({place_stem(n) for n in names}):
            dropped["covered_or_heldout:none_fits"] += 1
            continue
        for lang_i, lang in enumerate(LANGS):
            for n in range(int(options.get("none_per", 3))):
                cards = [card_of(c, lang, titles) for c in rng.sample(quests + travels, rng.randint(3, 8))]
                near = cards[0]
                answer = NONE_HEAD[lang].format(p=names[lang_i]) + "\n" + f"- {link(near)}"
                emit("none_fits", f"absent:{names[0]}", lang, rng.choice(NONE_ASK[lang]).format(p=names[lang_i]), [source(c) for c in cards], answer, n, no_place=True)
    build.dropped = dropped
    return out


def source_info(ctx: dict) -> dict:
    return {"raw": str(ctx["raw"]), "prompt": "scripts/ai-train/assistant_prompt_service.json", "dropped": dict(getattr(build, "dropped", {}))}
