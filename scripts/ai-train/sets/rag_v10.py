"""rag_answers edition 10 (#3294): kinds `numeric`, `compare`, `why`, `page`, `help` in the form the service sends.

Diagnosis of 05.12.2026 (scripts/ai-train/README.md → «Кандидат v10»): the live prompt carries the facts line,
the line «Почему подходит», page fragments and help cards, and the model has seen none of them (0 of 1777 train
rag_answers of v9). The kinds below are built over the same quest and article cards, in the service form
(`sets/service_prompt.py`), on five languages over the same cities (equal counts by construction).

Independence from evaluation: a city is skipped for a kind when any question of any `cases*.jsonl` names it in the
same skill (numbers / comparison / the page / dogs and children); `page` and `help` skip entities named by the
evaluation questions. The threshold numbers of `numeric` never repeat a number of an evaluation question.
Sets of #3358 (visitor, length, honest «нет») live in `sets/rag_visitor.py` and use the helpers of this module.
"""
from __future__ import annotations

import glob
import json
import random
import re
from collections import Counter
from pathlib import Path

from sets import assistant_prompt as AP
from sets.assistant_prompt import is_contour_question, norm_question, sanitize_fragment
from sets.common import record
from sets.service_prompt import PAGE_FRAGMENT_CHARS, PAGE_FRAGMENTS, build_user_message, snippet, system_prompt_service
from sets.site import html_to_text

LANGS = ("ru", "be", "uk", "pl", "en")
SET_NAME = "rag_answers"
LICENSE = "metravel.by own content (articles and quests by Julia and Sergey); answers assembled from card fields"
# ≈ 2048 tokens of the chat template at 2,6–3,0 characters per token (prompts are URL-heavy); prepare_training_data.py
# (--max-tokens 2048) drops the few that still exceed the limit, whole.
BUDGET = 5300
EVAL_GLOB = str(Path(__file__).resolve().parents[2] / "ai-assistant-eval" / "cases*.jsonl")

SKILL_RE = {
    "numeric": re.compile(r"\d|ровно|exactly|dokładnie|рівно|роўна|час|hour|годин|godzin|полтор|два |две |двух|три |пять", re.I),
    "compare": re.compile(r"коротк|короч|длинн|дольше|быстр|which|який|który|які|сравни|compare|порівняй|porównaj|параўнай|shorter|longer|kr[óo]tsz|dłuższ|довш|карацей|даўжэй|из них|з них|z nich", re.I),
    "why": re.compile(r"собак|dog|pies|песик|сабак|дет|ребён|ребен|дзіц|дитин|dziec|child|kid|\d+ (?:мин|хв|min)|час", re.I),
    "quests": re.compile(r"квест|квэст|quest", re.I),
    "page": re.compile(r"эт(?:от|а|у|ой) (?:квест|стат|страниц|маршрут|поезд)|цей|гэты|ten quest|this |ta strona|ta wycieczka", re.I),
}


def _eval_cases() -> list[list[str]]:
    """User texts of every evaluation case (turns and history), one list per case."""
    out = []
    for file in sorted(glob.glob(EVAL_GLOB)):
        for line in open(file, encoding="utf-8"):
            if not line.strip():
                continue
            case = json.loads(line)
            turns = case.get("turns") or [case.get("q")]
            history = [m["text"] for m in case.get("history", []) if m.get("role") == "user"]
            out.append([norm_question(t) for t in [*turns, *history] if t])
    return out


def _stems(q: dict) -> set[str]:
    name = norm_question(q.get("city_name") or "")
    alias = (q.get("city_alias") or "").lower()
    return {s for s in (name[:max(4, len(name) - 2)], alias[:max(4, len(alias) - 2)]) if s}


class Held:
    """Cities named by evaluation questions, per skill; numbers used by evaluation questions."""

    def __init__(self) -> None:
        # a multi-turn case names the city in one turn and asks the skill in another (lv59: «Летим в Питер…», «А какой из них короче?»),
        # so `named` matches city and skill over the whole case
        cases = _eval_cases()
        self.cases = [" ".join(case) for case in cases]
        self.questions = [q for case in cases for q in case]
        self.numbers = {t for q in self.questions for t in q.split() if t.isdigit()}
        self.tokens = {t for q in self.questions for t in q.split()}

    def named_pair(self, stems: set[str]) -> bool:
        """An article is the evaluation's when one question shares two of its proper-name stems (a country alone is not an entity)."""
        for q in self.questions:
            words = q.split()
            if sum(1 for s in stems if any(t.startswith(s) for t in words)) >= 2:
                return True
        return False

    def named(self, stems: set[str], skill: str | None = None) -> bool:
        rx = SKILL_RE.get(skill) if skill else None
        for q in self.cases:
            if rx and not rx.search(q):
                continue
            if any(t.startswith(s) for s in stems for t in q.split()):
                return True
        return False


_CITY_NAMES: dict | None = None


def city_name(alias: str, lang: str) -> str | None:
    """The city in the language of the question (scripts/ai-train/city_names.json, built from the site's own quest translations by
    build_city_names.py); None when the table has no trustworthy name — such a city gets no question in that language."""
    global _CITY_NAMES
    if _CITY_NAMES is None:
        _CITY_NAMES = json.loads((Path(__file__).resolve().parents[1] / "city_names.json").read_text(encoding="utf-8"))
    return (_CITY_NAMES.get(alias) or {}).get(lang)


# Spoken names the evaluation uses besides the site's own (lv59, lv138: «Летим/Едем в Питер…»); held-out matching only, never a question.
COLLOQUIAL = {"spb": ("Питер",)}


def city_stems(alias: str) -> set[str]:
    """Stems of the city in all five languages: evaluation questions in PL/EN/BE/UK name it in their own spelling."""
    names = [city_name(alias, l) for l in LANGS] + list(COLLOQUIAL.get(alias, ()))
    return {norm_question(n)[:max(4, len(norm_question(n)) - 2)] for n in names if n}


def plural_points(lang: str, n: int) -> str:
    return {"ru": f"{n} точек" if n % 10 != 1 or n % 100 == 11 else f"{n} точка"}.get(lang, str(n))


def cities(quests: list[dict], held: Held, skill: str, minimum: int = 2) -> dict[str, list[dict]]:
    """alias → quest cards (with duration and points) of cities the evaluation does not name for `skill`."""
    by_city: dict[str, list[dict]] = {}
    for card in quests:
        if card["duration"] and card["points"]:
            by_city.setdefault(card["alias"], []).append(card)
    return {a: cs for a, cs in sorted(by_city.items()) if len(cs) >= minimum and not held.named(cs[0]["stems"] | city_stems(a), skill)}


def source(card: dict, why: str = "", group: str = "") -> dict:
    return {"type": card["type"], "title": card["title"], "url": card["url"], "snippet": card["snippet"],
            **({"why": why} if why else {}), **({"group": group} if group else {})}


class Emitter:
    def __init__(self, out: list[dict], dropped: Counter, held: Held, set_name: str = SET_NAME) -> None:
        self.out, self.dropped, self.held, self.set_name = out, dropped, held, set_name

    def __call__(self, kind: str, key: str, lang: str, question: str, sources: list[dict], answer: str, n: int, *, system: str | None = None,
                 no_place: bool = False, visitor: str = "", history: list[dict] | None = None, must_see: str | None = None) -> bool:
        history = history or []
        if is_contour_question(question) or any(is_contour_question(m["content"]) for m in history if m["role"] == "user"):
            self.dropped[f"contour_question:{kind}"] += 1
            return False
        system = system or system_prompt_service(lang)
        user = build_user_message(question, sources, no_place, visitor)
        if len(system) + len(user) + len(answer) + sum(len(m["content"]) for m in history) > BUDGET:
            self.dropped[f"over_budget:{kind}"] += 1
            return False
        if must_see and sanitize_fragment(must_see) not in user:
            self.dropped[f"evidence_cut:{kind}"] += 1
            return False
        item = record(user, answer, set_name=self.set_name, license=LICENSE, kind=kind, key=key, id=f"{kind}:{key.split(':', 1)[-1]}:{lang}:{n}", system=system)
        if history:
            item["messages"] = [item["messages"][0], *history, *item["messages"][1:]]
        self.out.append(item)
        return True


def card_of(c: dict, lang: str, titles: dict) -> dict:
    """The card in the answer language: a quest keeps its translated title (as the screen shows it)."""
    if c["type"] != "quest" or lang == "ru":
        return c
    title = titles.get(c["url"].rsplit("/", 1)[-1], {}).get(lang)
    return {**c, "title": title} if title else c


# --- texts -------------------------------------------------------------------------------------------------------

UNIT_MIN = {"ru": "мин", "be": "хв", "uk": "хв", "pl": "min", "en": "min"}


def facts_of(c: dict, lang: str) -> str:
    """«8 точек, около 90 мин» in the answer language — numbers only from the card."""
    p, d = c["points"], c["duration"]
    return {
        "ru": f"{p} {('точка', 'точки', 'точек')[0 if p % 10 == 1 and p % 100 != 11 else 1 if 2 <= p % 10 <= 4 and not 12 <= p % 100 <= 14 else 2]}, около {d} мин",
        "be": f"пунктаў — {p}, каля {d} хв", "uk": f"точок — {p}, близько {d} хв", "pl": f"punktów — {p}, ok. {d} min", "en": f"{p} stops, about {d} min",
    }[lang]


def link(c: dict) -> str:
    return f"[{c['title'][:61].rsplit(' ', 1)[0] + '…' if len(c['title']) > 64 else c['title']}]({c['url']})"


NUM_ASK = {
    "max_points": {
        "ru": ("{city}: нужен один квест, где не больше {b} точек. Какой выбрать?", "{city} — какой квест подходит, если точек должно быть не больше {b}?"),
        "be": ("{city}: патрэбны адзін квэст, дзе не больш за {b} пунктаў. Які абраць?",),
        "uk": ("{city}: потрібен один квест, де не більше {b} точок. Який обрати?",),
        "pl": ("{city}: potrzebuję jednego questu, w którym jest nie więcej niż {b} punktów. Który wybrać?",),
        "en": ("{city}: I need one quest with no more than {b} stops. Which one should I take?",),
    },
    "min_points": {
        "ru": ("{city}: покажи квест, где больше {b} точек.", "{city} — какой квест длиннее по точкам: нужно больше {b}?"),
        "be": ("{city}: пакажы квэст, дзе болей за {b} пунктаў.",),
        "uk": ("{city}: покажи квест, де більше ніж {b} точок.",),
        "pl": ("{city}: pokaż quest, w którym jest więcej niż {b} punktów.",),
        "en": ("{city}: show me a quest with more than {b} stops.",),
    },
    "min_minutes": {
        "ru": ("{city}: какой квест идёт дольше {b} минут?", "{city} — нужен квест подольше, больше {b} минут."),
        "be": ("{city}: які квэст ідзе даўжэй за {b} хвілін?",),
        "uk": ("{city}: який квест триває довше ніж {b} хвилин?",),
        "pl": ("{city}: który quest trwa dłużej niż {b} minut?",),
        "en": ("{city}: which quest takes longer than {b} minutes?",),
    },
    "exact_n": {
        "ru": ("{city}: назови ровно {k} квеста не длиннее {b} минут.", "{city} — дай ровно {k} квеста, каждый до {b} минут."),
        "be": ("{city}: назаві роўна {k} квэсты, кожны не даўжэй за {b} хвілін.",),
        "uk": ("{city}: назви рівно {k} квести, кожен не довше {b} хвилин.",),
        "pl": ("{city}: podaj dokładnie {k} questy, każdy nie dłuższy niż {b} minut.",),
        "en": ("{city}: give me exactly {k} quests, each no longer than {b} minutes.",),
    },
}
NUM_HEAD = {
    "fit": {"ru": "Под условие подходит:", "be": "Пад умову падыходзіць:", "uk": "За умовою підходить:", "pl": "Pod warunek pasuje:", "en": "These fit the condition:"},
    "part": {"ru": "Под условие подходят только {n} из найденных квестов:", "be": "Пад умову падыходзяць толькі {n} з знойдзеных квэстаў:",
             "uk": "За умовою підходять лише {n} із знайдених квестів:", "pl": "Pod warunek pasują tylko {n} z znalezionych questów:",
             "en": "Only {n} of the quests found fit the condition:"},
    "none": {"ru": "Ни один из найденных квестов не подходит под условие. Ближе всего по числам:", "be": "Ніводзін з знойдзеных квэстаў не падыходзіць пад умову. Бліжэй за ўсё па лічбах:",
             "uk": "Жоден зі знайдених квестів не підходить за умовою. Найближче за числами:", "pl": "Żaden ze znalezionych questów nie spełnia warunku. Najbliżej liczbowo:",
             "en": "None of the quests found fits the condition. Closest by the numbers:"},
}
CMP_ASK = {
    "shorter": {"ru": ("Какой короче: «{a}» или «{b}»?", "Что быстрее пройти — «{a}» или «{b}»?"), "be": ("Які карацей: «{a}» ці «{b}»?",),
                "uk": ("Який коротший: «{a}» чи «{b}»?",), "pl": ("Który jest krótszy: «{a}» czy «{b}»?",), "en": ("Which is shorter: «{a}» or «{b}»?",)},
    "longer": {"ru": ("Какой идёт дольше: «{a}» или «{b}»?",), "be": ("Які ідзе даўжэй: «{a}» ці «{b}»?",), "uk": ("Який триває довше: «{a}» чи «{b}»?",),
               "pl": ("Który trwa dłużej: «{a}» czy «{b}»?",), "en": ("Which takes longer: «{a}» or «{b}»?",)},
    "points": {"ru": ("В каком больше точек: «{a}» или «{b}»?",), "be": ("У якім больш пунктаў: «{a}» ці «{b}»?",), "uk": ("У якому більше точок: «{a}» чи «{b}»?",),
               "pl": ("W którym jest więcej punktów: «{a}» czy «{b}»?",), "en": ("Which has more stops: «{a}» or «{b}»?",)},
}
CMP_ANS = {
    "shorter": {"ru": "{w} короче: {nw} мин против {nl} мин у {l}.", "be": "{w} карацей: {nw} хв супраць {nl} хв у {l}.", "uk": "{w} коротший: {nw} хв проти {nl} хв у {l}.",
                "pl": "{w} jest krótszy: {nw} min wobec {nl} min w {l}.", "en": "{w} is shorter: {nw} min versus {nl} min for {l}."},
    "longer": {"ru": "{w} идёт дольше: {nw} мин против {nl} мин у {l}.", "be": "{w} ідзе даўжэй: {nw} хв супраць {nl} хв у {l}.", "uk": "{w} триває довше: {nw} хв проти {nl} хв у {l}.",
               "pl": "{w} trwa dłużej: {nw} min wobec {nl} min w {l}.", "en": "{w} takes longer: {nw} min versus {nl} min for {l}."},
    "points": {"ru": "Больше точек в {w}: {nw} против {nl} у {l}.", "be": "Больш пунктаў у {w}: {nw} супраць {nl} у {l}.", "uk": "Більше точок у {w}: {nw} проти {nl} у {l}.",
               "pl": "Więcej punktów jest w {w}: {nw} wobec {nl} w {l}.", "en": "{w} has more stops: {nw} versus {nl} for {l}."},
}
CMP_TIE = {"ru": "Одинаково: {a} и {b} — по {n} {unit}.", "be": "Аднолькава: {a} і {b} — па {n} {unit}.", "uk": "Однаково: {a} і {b} — по {n} {unit}.",
           "pl": "Tak samo: {a} i {b} — po {n} {unit}.", "en": "The same: {a} and {b} — {n} {unit} each."}
UNIT_POINTS = {"ru": "точек", "be": "пунктаў", "uk": "точок", "pl": "punktów", "en": "stops"}


def _pick_threshold(shape: str, cs: list[dict], target: str, rng: random.Random, held: Held) -> tuple[int, list[dict], int] | None:
    """A threshold, the fitting cards and `k` for exact_n, hitting the wanted outcome ('fit' | 'part' | 'none')."""
    field = "duration" if shape in ("min_minutes", "exact_n") else "points"
    grid = {"duration": (40, 50, 70, 80, 95, 110, 130, 140, 160, 200, 220, 250), "points": (5, 6, 7, 8, 9, 10, 11, 12, 13, 14)}[field]
    for _ in range(60):
        b = rng.choice(grid)
        if str(b) in held.numbers:
            continue
        ok = (lambda c: c[field] <= b) if shape in ("max_points", "exact_n") else (lambda c: c[field] > b)
        fit = [c for c in cs if ok(c)]
        k = 2 if shape == "exact_n" else 1
        outcome = "none" if not fit else "fit" if len(fit) >= k and (shape != "exact_n" or len(fit) >= 2) else "part"
        if shape != "exact_n" and outcome == "part":
            outcome = "fit"
        if outcome == target:
            return b, fit, k
    return None


def numeric(emit: Emitter, quests: list[dict], titles: dict, rng: random.Random, per_city: int) -> None:
    pool = cities(quests, emit.held, "numeric")
    foreign_all = [c for cs in pool.values() for c in cs]
    for alias, cs in pool.items():
        for lang in LANGS:
            place = city_name(alias, lang)
            if not place:
                continue
            for v in range(per_city):
                shape = ("max_points", "min_points", "min_minutes", "exact_n")[(v + len(alias)) % 4]
                target = ("fit", "none", "part")[(v + len(alias) + LANGS.index(lang)) % 3]
                if shape != "exact_n" and target == "part":
                    target = "fit"
                own = rng.sample(cs, min(len(cs), rng.randint(2, 4)))
                picked = _pick_threshold(shape, own, target, rng, emit.held)
                if not picked:
                    continue
                b, fit, k = picked
                others = rng.sample([c for c in foreign_all if c["alias"] != alias], rng.randint(0, 2))
                cards = [card_of(c, lang, titles) for c in own + others]
                rng.shuffle(cards)
                order = {c["url"]: i for i, c in enumerate(cards)}
                fit_cards = sorted((card_of(c, lang, titles) for c in fit), key=lambda c: order[c["url"]])
                question = rng.choice(NUM_ASK[shape][lang]).format(city=place, b=b, k=k)
                field = "duration" if shape in ("min_minutes", "exact_n") else "points"
                if target == "none":
                    near = sorted((card_of(c, lang, titles) for c in own), key=lambda c: abs(c[field] - b))[:1]
                    head, items = NUM_HEAD["none"][lang], near
                elif shape == "exact_n" and len(fit_cards) < k:
                    head, items = NUM_HEAD["part"][lang].format(n=len(fit_cards)), fit_cards
                elif shape == "exact_n":
                    head, items = NUM_HEAD["fit"][lang], fit_cards[:k]
                else:
                    head, items = NUM_HEAD["fit"][lang], fit_cards[:1]
                answer = head + "\n" + "\n".join(f"- {link(c)} — {facts_of(c, lang)}" for c in items)
                emit("numeric", f"place:{alias}", lang, question, [source(c) for c in cards], answer, v * 10 + (0 if target == "fit" else 1 if target == "none" else 2))


def compare(emit: Emitter, quests: list[dict], titles: dict, rng: random.Random, per_city: int) -> None:
    pool = cities(quests, emit.held, "compare")
    for alias, cs in pool.items():
        for lang in LANGS:
            for v in range(per_city):
                field_kind = ("shorter", "longer", "points")[(v + LANGS.index(lang) + len(alias)) % 3]
                field = "points" if field_kind == "points" else "duration"
                pairs = [(a, b) for i, a in enumerate(cs) for b in cs[i + 1:]]
                rng.shuffle(pairs)
                pair = next((p for p in pairs if p[0][field] != p[1][field]), None)
                tie = v == per_city - 1 and next((p for p in pairs if p[0][field] == p[1][field]), None)
                if tie:
                    pair = tie
                if not pair:
                    continue
                a, b = (card_of(c, lang, titles) for c in rng.sample(list(pair), 2))
                rest = [card_of(c, lang, titles) for c in rng.sample(cs, min(len(cs), 1)) if c["url"] not in (a["url"], b["url"])]
                cards = [a, b, *rest]
                rng.shuffle(cards)
                question = rng.choice(CMP_ASK[field_kind][lang]).format(a=a["title"], b=b["title"])
                if a[field] == b[field]:
                    unit = UNIT_POINTS[lang] if field == "points" else UNIT_MIN[lang]
                    answer = CMP_TIE[lang].format(a=link(a), b=link(b), n=a[field], unit=unit)
                else:
                    pick_small = field_kind == "shorter"
                    win, lose = (a, b) if (a[field] < b[field]) == pick_small else (b, a)
                    answer = CMP_ANS[field_kind][lang].format(w=link(win), l=link(lose), nw=win[field], nl=lose[field])
                emit("compare", f"place:{alias}", lang, question, [source(c) for c in cards], answer, v)


WHY_ASK = {
    "dog": {"ru": "{city}: что пройти с собакой?", "be": "{city}: што прайсці з сабакам?", "uk": "{city}: що пройти з собакою?", "pl": "{city}: co przejść z psem?", "en": "{city}: which quest can I do with a dog?"},
    "kids": {"ru": "{city}: какой квест взять с ребёнком?", "be": "{city}: які квэст абраць з дзіцем?", "uk": "{city}: який квест обрати з дитиною?", "pl": "{city}: jaki quest wybrać z dzieckiem?", "en": "{city}: which quest suits a child?"},
    "minutes": {"ru": "{city}: есть ли квест не дольше {b} минут?", "be": "{city}: ці ёсць квэст не даўжэй за {b} хвілін?", "uk": "{city}: чи є квест не довше {b} хвилин?",
                "pl": "{city}: czy jest quest nie dłuższy niż {b} minut?", "en": "{city}: is there a quest no longer than {b} minutes?"},
}
WHY_WORDS = {  # the words of the «Почему подходит» line (judgeCard reasons) in the answer language
    "dog": {"ru": "можно с собакой", "be": "можна з сабакам", "uk": "можна з собакою", "pl": "można z psem", "en": "dogs allowed"},
    "kids": {"ru": "детский", "be": "дзіцячы", "uk": "дитячий", "pl": "dla dzieci", "en": "for children"},
    "family": {"ru": "семейный", "be": "сямейны", "uk": "сімейний", "pl": "rodzinny", "en": "family"},
    "age": {"ru": "{a}–{b} лет", "be": "{a}–{b} гадоў", "uk": "{a}–{b} років", "pl": "{a}–{b} lat", "en": "ages {a}–{b}"},
    "min": {"ru": "{n} мин", "be": "{n} хв", "uk": "{n} хв", "pl": "{n} min", "en": "{n} min"},
}


def why(emit: Emitter, quests: list[dict], titles: dict, rng: random.Random, per_city: int) -> None:
    pool = cities(quests, emit.held, "why")
    for alias, cs in pool.items():
        for lang in LANGS:
            place = city_name(alias, lang)
            if not place:
                continue
            for v in range(per_city):
                shape = ("dog", "kids", "minutes")[(v + LANGS.index(lang) + len(alias)) % 3]
                if shape == "dog":
                    good = [c for c in cs if c["pet"]]
                    reason = lambda c, l: WHY_WORDS["dog"][l]  # noqa: E731
                    why_line = lambda c: "можно с собакой"  # noqa: E731
                elif shape == "kids":
                    good = [c for c in cs if c.get("audience") and c["audience"]["kind"] in ("kids", "family")]

                    def reason(c, l):
                        w = c["audience"]
                        age = f", {WHY_WORDS['age'][l].format(a=w['age'][0], b=w['age'][1])}" if w["kind"] == "kids" and w["age"] else ""
                        return WHY_WORDS[w["kind"]][l] + age

                    def why_line(c):
                        w = c["audience"]
                        return ("детский" if w["kind"] == "kids" else "семейный") + (f", {w['age'][0]}–{w['age'][1]} лет" if w["kind"] == "kids" and w["age"] else "")
                else:
                    limit = rng.choice((60, 90, 120, 150, 180))
                    if str(limit) in emit.held.numbers:
                        continue
                    good = [c for c in cs if c["duration"] <= limit]
                    reason = lambda c, l: WHY_WORDS["min"][l].format(n=c["duration"])  # noqa: E731
                    why_line = lambda c: f"{c['duration']} мин"  # noqa: E731
                if not good:
                    continue
                # a fitting card past the third is not shown: the service marks every fitting card with «Почему подходит»
                bad = [c for c in cs if c not in good][:2]
                good = good[:3]
                shown = [(c, why_line(c)) for c in good] + [(c, "") for c in bad]
                shown = [(card_of(c, lang, titles), w) for c, w in shown]
                question = WHY_ASK[shape][lang].format(city=place, b=limit if shape == "minutes" else 0)
                answer = "\n".join(f"- {link(card_of(c, lang, titles))} — {reason(c, lang)}" for c in good)
                emit("why", f"place:{alias}", lang, question, [source(c, w) for c, w in shown], answer, v)


# page ------------------------------------------------------------------------------------------------------------

TOPICS = {  # stem (Russian text) → «about …» in each language
    "парковк": {"ru": "про парковку", "be": "пра паркоўку", "uk": "про паркування", "pl": "o parkingu", "en": "about parking"},
    "билет": {"ru": "про билеты", "be": "пра білеты", "uk": "про квитки", "pl": "o biletach", "en": "about tickets"},
    "автобус": {"ru": "про транспорт", "be": "пра транспарт", "uk": "про транспорт", "pl": "o transporcie", "en": "about transport"},
    "кафе": {"ru": "про еду", "be": "пра ежу", "uk": "про їжу", "pl": "o jedzeniu", "en": "about food"},
    "ночёв": {"ru": "про ночлег", "be": "пра начлег", "uk": "про нічліг", "pl": "o noclegu", "en": "about accommodation"},
    "цен": {"ru": "про цены", "be": "пра цэны", "uk": "про ціни", "pl": "o cenach", "en": "about prices"},
}
# A topic is on the page only as a word of its own: a bare stem matched «центр»/«полноценный» as «цен» and «кафедральный» as
# «кафе», and the RU answer quoted that sentence. `near` holds the other words of the topic: a page that has any of them
# is not a «на странице этого нет» sample («билет 93 zł», «на стоянке», «на поезде»).
_W = r"(?<![а-яёa-z])"
TOPIC_RX = {
    "парковк": (_W + r"парковк", r"парковк|стоянк|паркинг|припарков|parking"),
    "билет": (_W + r"билет", r"билет|касс[аеуы]|вход\w*\s+(?:плат|бесплат|стои)|стоимост|zł|злот|€|евро|(?<![а-яё])руб"),
    "автобус": (_W + r"автобус", r"автобус|(?<![а-яё])поезд(?![кч])|электричк|маршрутк|трамва|(?<![а-яё])метро(?![а-яё])|такси|транспорт|вокзал|(?<![а-яё])bolt|(?<![а-яё])uber"),
    "кафе": (_W + r"кафе(?![а-яё])", r"(?<![а-яё])кафе(?![а-яё])|ресторан|(?<![а-яё])поел|покушал|(?<![а-яё])(?:по)?обед|ужин|завтрак|(?<![а-яё])ед[аыуе](?![а-яё])|кухн|столов|перекус|пицц|(?<![а-яё])бар(?![а-яё])"),
    "ночёв": (r"ночёв|ночев", r"ночёв|ночев|ночлег|(?<![а-яё])отел|гостиниц|хостел|(?<![а-яё])жиль|апартамент|кемпинг|палатк|заселил|booking"),
    "цен": (_W + r"цен(?:а|ы|у|е|ой|ам|ами|ах)?(?![а-яё])", r"(?<![а-яё])цен(?:а|ы|у|е|ой|ам|ами|ах)?(?![а-яё])|стоимост|(?<![а-яё])руб|евро|€|\$|злот|zł|(?<![а-яё])(?:бес)?платн|(?<![а-яё])стои(?:т|л[аои]?)\s+\d"),
}
PAGE_Q = {"ru": "Что на этой странице сказано {t}?", "be": "Што на гэтай старонцы сказана {t}?", "uk": "Що на цій сторінці сказано {t}?",
          "pl": "Co ta strona mówi {t}?", "en": "What does this page say {t}?"}
PAGE_NONE = {"ru": "На странице [{t}]({u}) этого нет.", "be": "На старонцы [{t}]({u}) гэтага няма.", "uk": "На сторінці [{t}]({u}) цього немає.",
             "pl": "Na stronie [{t}]({u}) tego nie ma.", "en": "This is not on the page [{t}]({u})."}
PAGE_YES_RU = ("На странице [{t}]({u}): «{s}»", "По странице [{t}]({u}): «{s}»")


def _windows(text: str, key: str | None, rng: random.Random) -> list[str]:
    """Up to three windows of ≤ 400 characters; the first starts at the sentence matching the regex `key` when one is given."""
    sentences = re.split(r"(?<=[.!?…])\s+", re.sub(r"\s+", " ", text).strip())
    hit = next((i for i, s in enumerate(sentences) if key and re.search(key, s.lower())), None)
    starts = ([hit] if hit is not None else []) + [i for i in (0, len(sentences) // 2, len(sentences) * 3 // 4) if i != hit]
    out = []
    for i in starts[:PAGE_FRAGMENTS]:
        window = ""
        for s in sentences[i:]:
            if len(window) + len(s) + 1 > PAGE_FRAGMENT_CHARS:
                break
            window = f"{window} {s}".strip()
        if window and window not in out:
            out.append(window)
    return out


def page(emit: Emitter, travels: list[dict], quests: list[dict], titles: dict, rng: random.Random, n_travels: int, n_quests: int) -> None:
    rule_system = lambda lang: system_prompt_service(lang, page=True)  # noqa: E731
    # «на странице этого нет» is emitted only up to the number of answers that DO have the content in the same language
    # (a quote in RU, the facts of a translated quest elsewhere): otherwise the model learns to refuse by default.
    yes = {l: 0 for l in LANGS}
    none_pending: dict[str, list] = {l: [] for l in LANGS}
    for t in rng.sample(travels, min(n_travels * 2, len(travels))):
        if emit.held.named_pair(t["stems"]) or not t["body_full"]:
            continue
        topic = rng.choice(list(TOPICS))
        body = t["body_full"]
        hit_rx, near_rx = TOPIC_RX[topic]
        present = bool(re.search(hit_rx, body.lower()))
        if not present and re.search(near_rx, body.lower()):
            continue  # the page talks about the topic in other words: neither a quote nor «этого нет»
        windows = _windows(body, hit_rx if present else None, rng)
        if present and not any(re.search(hit_rx, w.lower()) for w in windows):
            continue
        card = {**t, "snippet": f"{t['facts']}. " + " … ".join(windows)}
        key = f"page:{t['url']}"
        for lang in LANGS:
            question = PAGE_Q[lang].format(t=TOPICS[topic][lang])
            if present and lang == "ru":
                sentence = next((s for w in windows for s in re.split(r"(?<=[.!?…])\s+", w) if re.search(hit_rx, s.lower())), "")
                if not 25 <= len(sentence) <= 220 or sentence.count("«") != sentence.count("»"):
                    continue
                answer = rng.choice(PAGE_YES_RU).format(t=card["title"][:60], u=card["url"], s=sentence.strip())
            elif not present:
                answer = PAGE_NONE[lang].format(t=card["title"][:60], u=card["url"])
                none_pending[lang].append(("page", key, lang, question, [source(card, group="page")], answer, 0, rule_system(lang)))
                continue
            else:
                continue
            if emit("page", key, lang, question, [source(card, group="page")], answer, 0, system=rule_system(lang)):
                yes[lang] += 1
        n_travels -= 1
        if n_travels <= 0:
            break
    PAGE_FACTS_Q = {"ru": "Сколько точек в этом квесте и сколько он длится?", "be": "Колькі пунктаў у гэтым квэсце і колькі ён доўжыцца?", "uk": "Скільки точок у цьому квесті і скільки він триває?",
                    "pl": "Ile punktów ma ten quest i ile trwa?", "en": "How many stops does this quest have and how long does it take?"}
    PAGE_FACTS_A = {"ru": "В квесте {l} {f}.", "be": "У квэсце {l}: {f}.", "uk": "У квесті {l}: {f}.", "pl": "Quest {l}: {f}.", "en": "The quest {l}: {f}."}
    for c in rng.sample(quests, min(n_quests * 2, len(quests))):
        if not (c["duration"] and c["points"]) or emit.held.named(c["stems"], "page"):
            continue
        key = f"page:{c['url']}"
        for lang in LANGS:
            lc = card_of(c, lang, titles)
            answer = PAGE_FACTS_A[lang].format(l=link(lc), f=facts_of(lc, lang))
            if emit("page", key, lang, PAGE_FACTS_Q[lang], [source({**lc, "snippet": c["snippet"]}, group="page")], answer, 1, system=rule_system(lang)):
                yes[lang] += 1
        n_quests -= 1
        if n_quests <= 0:
            break
    for lang in LANGS:
        for kind, key, l, question, sources, answer, n, system in none_pending[lang][:yes[lang]]:
            emit(kind, key, l, question, sources, answer, n, system=system)


# help ------------------------------------------------------------------------------------------------------------

HELP_TITLES = {  # api page names of the corpus pages (scripts/ai-assist/helpPages.ts), url path → locale → name
    "/quests": {"ru": "Квесты", "be": "Квэсты", "uk": "Квести", "pl": "Questy", "en": "Quests"},
    "/about": {"ru": "О сайте", "be": "Аб сайце", "uk": "Про сайт", "pl": "O serwisie", "en": "About the site"},
    "/registration": {"ru": "Регистрация", "be": "Рэгістрацыя", "uk": "Реєстрація", "pl": "Rejestracja", "en": "Registration"},
    "/app": {"ru": "Приложение", "be": "Дадатак", "uk": "Застосунок", "pl": "Aplikacja", "en": "Application"},
}


# The help entry each evaluation question about the site asks (group `site_help*` except the control, or expect `help`).
# The questions are paraphrases («Is the site free to use?» → help-price-site), so the exact-question check alone let
# 10 of the asked entries into training. A new case of that group without a line here fails the build.
HELP_EVAL_ENTRIES = {
    "lv38": "help-price-quests", "lv39": "help-quest-offline", "lv40": "help-quest-registration", "lv41": "help-quest-no-guide",
    "lv42": "help-quest-app-needed", "lv87": "help-price-quests", "lv88": "help-article-add", "lv89": "help-app-exists",
    "lv90": "help-registration-needed", "lv91": "help-quest-hints", "lv92": "help-quest-progress", "lv93": "help-contact",
    "lv94": "help-quest-offline", "lv95": "help-quest-print", "lv96": "help-languages", "lv97": "help-price-site",
    "lv98": "help-article-moderation-time",
}


def help_heldout() -> set[str]:
    asked = set()
    for file in sorted(glob.glob(EVAL_GLOB)):
        for line in open(file, encoding="utf-8"):
            case = json.loads(line) if line.strip() else {}
            group = str(case.get("group") or "")
            if case.get("expect") == "help" or (group.startswith("site_help") and group != "site_help_control"):
                asked.add(case["id"])
    unmapped = sorted(asked - set(HELP_EVAL_ENTRIES))
    if unmapped:
        raise ValueError(f"rag_answers edition 10: map the help entry of evaluation cases {unmapped} in HELP_EVAL_ENTRIES")
    return set(HELP_EVAL_ENTRIES.values())


def help_cards(emit: Emitter, root: Path, rng: random.Random, per_entry: int) -> None:
    corpus = {lang: json.loads((root / "scripts" / "ai-index" / "sources" / "help" / f"help.{lang}.json").read_text(encoding="utf-8")) for lang in LANGS}
    heldout = help_heldout()
    for index, entry in enumerate(corpus["ru"]):
        if not entry.get("approved") or entry["url"] not in HELP_TITLES:
            continue
        # entity-level hold-out: an entry any evaluation question asks is not trained, in any language
        if entry["id"] in heldout or any(is_contour_question(q) for lang in LANGS for e in corpus[lang] if e["id"] == entry["id"] for q in e["questions"]):
            emit.dropped["heldout_entry:help"] += 1
            continue
        for lang in LANGS:
            e = next((x for x in corpus[lang] if x["id"] == entry["id"]), None)
            if not e:
                continue
            url = f"https://metravel.by{entry['url']}"
            for n in range(min(per_entry, len(e["questions"]))):
                question = e["questions"][n]
                card = {"type": "help", "title": e["questions"][0], "url": url, "snippet": e["answer"]}
                if len(e["answer"].strip()) > 400:
                    emit.dropped["long_answer:help"] += 1
                    continue
                answer = f"{e['answer'].strip()}\n\n[{HELP_TITLES[entry['url']][lang]}]({url})"
                emit("help", f"help:{entry['id']}", lang, question, [card], answer, n, system=system_prompt_service(lang, help=True))


# orchestration ---------------------------------------------------------------------------------------------------

def prepare_cards(travels_raw: list[dict], quests_raw: list[dict], quest_card, travel_facts_line) -> tuple[list[dict], list[dict]]:
    """Service-form cards: quest = facts line (+ audience, dog) and a 60-character fragment; article = facts line and
    a 120-character fragment (search.ts ASK_FRAGMENT_CHARS). Extra fields are for the generators, not for the prompt."""
    quests = []
    for q in quests_raw:
        if not (q.get("quest_id") and q.get("title") and q.get("city_alias")):
            continue
        c = quest_card(q, audience=True, facts=True)
        intro = q.get("intro") if isinstance(q.get("intro"), dict) else {}
        fragment = snippet(str(intro.get("story") or ""), 60)
        quests.append({**c, "alias": q["city_alias"], "city": (q.get("city_name") or "").strip(), "stems": _stems(q), "pet": q.get("pet_friendly") is True,
                       "fragment": fragment, "snippet": ". ".join(p for p in (c["snippet"], fragment) if p)})
    travels = []
    for t in travels_raw:
        if not (t.get("slug") and (t.get("name") or t.get("title"))):
            continue
        facts = travel_facts_line(t, facts=True)
        body = re.sub(r"\s+", " ", html_to_text(t.get("description"))).strip()
        title = (t.get("name") or t.get("title")).strip()
        # proper names only: the capitalised words of the title (a generic word like «маршрут» is in every evaluation question)
        names = [w for w in re.findall(r"[^\W\d_]+", title) if w[:1].isupper() and len(w) >= 5]
        stems = {w.lower().replace("ё", "е")[:max(4, len(w) - 2)] for w in names}
        travels.append({"type": "travel", "title": title, "url": f"https://metravel.by/travels/{t['slug']}", "facts": facts, "body_full": body,
                        "snippet": ". ".join(p for p in (facts, snippet(body, 120)) if p), "stems": stems})
    return travels, quests


def build_v10(ctx: dict, options: dict, out: list[dict], dropped: Counter, travels_raw, quests_raw, titles, quest_card, travel_facts_line) -> None:
    rng = random.Random(f"{ctx['seed']}:rag_answers:10")
    held = Held()
    emit = Emitter(out, dropped, held)
    travels, quests = prepare_cards(travels_raw, quests_raw, quest_card, travel_facts_line)
    per = int(options.get("v10_per_city", 2))
    numeric(emit, quests, titles, rng, per)
    compare(emit, quests, titles, rng, per)
    why(emit, quests, titles, rng, per)
    page(emit, travels, quests, titles, rng, int(options.get("page_travels", 50)), int(options.get("page_quests", 50)))
    help_cards(emit, Path(__file__).resolve().parents[3], rng, int(options.get("help_per_entry", 2)))
