#!/usr/bin/env python3
"""
План статей по годовому фотоархиву: инвентарь → поездки → сверка с сайтом.

Зачем: перед серией статей за год (папка вида «НАШИ ФОТКИ/2026/<месяц>/…»; дни — «ДД.ММ Место — что внутри»)
нужно до первой строки текста знать, какие поездки в архиве есть, какие из них
уже описаны на сайте (та же поездка или то же место в другой год), а какие —
быт, дом и торговые центры. Глазами по 16 тыс. файлов это не делается, а дубль
статьи потом стоит дороже, чем сверка сейчас.

Что делает (только чтение диска и публичного API, в прод ничего не пишет):
  1. обходит месяцы года; папка первого уровня месяца = поездка, её подпапки
     (Балтика/…, GR 21/…) = дни; каждая папка читается без рекурсии;
  2. по выборке кадров каждой папки читает EXIF (exiftool: дата, GPS — HEIC и
     MOV тоже), считает фото/видео/скриншоты и файлы владельца (txt, kml, аудио);
  3. помечает быт: папки «Дом…», ТЦ, кадры у дома. Центр дома считается по
     «Дом»-папкам ВСЕГО года (и с --month) и остаётся в памяти: у поездок «у
     дома» нет ни геокода, ни сверки, ни координат в выходных файлах, а у
     остальных поездок отбрасываются кадры в радиусе дома;
  4. кластеризует точки съёмки поездки, для центров кластеров берёт
     reverse-геокод (Nominatim ≥1,1 с, на 429 геокод выключается) и свои
     статьи рядом (`/api/travels/near-location/`, только автор 1);
  5. пишет `plan.json` и `PLAN.md` по месяцам с подсказкой решения
     (см. легенду в PLAN.md) и метками соседних строк года.

Подсказка — не решение: решение (новая статья, дописать <id>, объединить,
пропустить) и вопросы владельцу ставит оркестратор по
`references/year-batch.md`. Выход — только в ignored `.codex-temp/`.

Использование:
    python3 year_plan.py "<папка года>" --out .codex-temp/articles/2026/plan \
        [--year 2026] [--month май] [--sample 40] [--no-geocode] [--no-site] [--refresh]
"""

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

# Каждый запрос к проду берёт место в общем бюджете машины (#5229).
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../../scripts/lib"))
import prod_load_gate  # noqa: E402,F401

API = "https://metravel.by/api"
UA = "metravel-year-plan/1.0"
PHOTO_EXT = (".jpg", ".jpeg", ".heic")
IMAGE_EXT = PHOTO_EXT + (".png",)
VIDEO_EXT = (".mov", ".mp4", ".avi")
MEDIA_EXT = IMAGE_EXT + VIDEO_EXT
NOTE_EXT = (".txt", ".md", ".kml", ".gpx", ".pdf", ".mp3", ".wav", ".m4a")
MINOR_PHOTOS = 20
CLUSTER_KM = 1.2
HOME_KM = 1.5
LOCAL_KM = 15.0
SAME_PLACE_KM = 5.0
NEAR_LIMIT = 25
SITE_TTL_S = 24 * 3600
MONTHS_RU = {
    "январ": 1, "феврал": 2, "март": 3, "апрел": 4, "май": 5, "мая": 5, "июн": 6,
    "июл": 7, "август": 8, "сентябр": 9, "октябр": 10, "ноябр": 11, "декабр": 12,
}
# Дом — только папка, имя которой начинается словом «Дом» («Дом, 5 января…»,
# «Дом Краков», после префикса даты — «07.11 Дом — …»); «Домик в горах»,
# «Дом Шагала» в середине имени — не дом. Проверять по name_core().
HOME_NAME = re.compile(r"^(дом|home)(?![а-яёa-z])", re.I)
# Быт без привязки к месту — пропуск.
SKIP_NAME = re.compile(r"galeria|торгов|(^|[\s,.-])тц([\s,.-]|$)|shopping|^разобрать$|смонтирован|исправленн|^скриншот", re.I)
# Праздник — пропуск только у дома: «Новый год в Закопане» — поездка.
HOLIDAY_NAME = re.compile(r"нов(ый|ым) год|рождеств|валентин|(^|\s)др(\s|$)|день рождения", re.I)


def nfc(s):
    return unicodedata.normalize("NFC", s)


# Папки дней с 09.12.2026 называются «ДД.ММ Место — что внутри», многодневные —
# «ДД–ДД.ММ …» или «ДД.ММ–ДД.ММ …» (память feedback_photo_month_folders_date_first_caption).
DATE_PREFIX = re.compile(r"^(\d{1,2})(?:\.(\d{1,2}))?(?:\s*[–-]\s*\d{1,2}\.(\d{1,2}))?\s+")


def name_core(name):
    """«07.11 Дом — собака» → «Дом — собака»; старые имена не меняются."""
    n = nfc(name).strip()
    m = DATE_PREFIX.match(n)
    if m and (m.group(2) or m.group(3)):
        return n[m.end():]
    return n


def month_num(name):
    n = nfc(name).lower()
    for stem, num in MONTHS_RU.items():
        if n.startswith(stem):
            return num
    return None


def folder_date(name, year=None):
    """«Краков, 7 марта 2026 г.» / «28.06.2026 - …» / «07.11 Краков — …» (год из
    папки года; у диапазона — первый день) → 'YYYY-MM-DD' или None."""
    n = nfc(name).lower()
    m = DATE_PREFIX.match(n)
    if m and year and re.fullmatch(r"\d{4}", str(year)) and not re.match(r"\d{1,2}\.\d{1,2}\.\d{4}", n):
        mon = m.group(2) or m.group(3)
        if mon and 1 <= int(mon) <= 12 and 1 <= int(m.group(1)) <= 31:
            return f"{year}-{int(mon):02d}-{int(m.group(1)):02d}"
    m = re.search(r"(\d{1,2})\.(\d{1,2})\.(\d{4})", n)
    if m:
        return f"{m.group(3)}-{int(m.group(2)):02d}-{int(m.group(1)):02d}"
    m = re.search(r"(\d{1,2})\s+([а-яё]+)\s+(\d{4})", n)
    if m:
        mn = month_num(m.group(2))
        if mn:
            return f"{m.group(3)}-{mn:02d}-{int(m.group(1)):02d}"
    return None


def haversine(a, b):
    r = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp, dl = p2 - p1, math.radians(b[1] - a[1])
    x = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(x))


def entries(path):
    try:
        return sorted((e for e in os.scandir(path) if not e.name.startswith(".")), key=lambda e: nfc(e.name))
    except OSError:
        return []


def files_in(path, exts):
    """Файлы папки БЕЗ рекурсии: подпапки — отдельные дни поездки."""
    return [e.path for e in entries(path) if e.is_file() and os.path.splitext(e.name)[1].lower() in exts]


def subdirs(path):
    return [e.path for e in entries(path) if e.is_dir()]


def discover(year_dir):
    """→ [{month, trip, trip_path, albums:[path…]}]. Поездка = первый уровень месяца."""
    trips = []
    for mdir in subdirs(year_dir):
        mname = nfc(os.path.basename(mdir))
        if files_in(mdir, MEDIA_EXT):
            trips.append({"month": mname, "trip": f"{mname} (корень)", "trip_path": mdir, "albums": [mdir]})
        for tdir in subdirs(mdir):
            albums = []
            for root, dirs, _files in os.walk(tdir):
                dirs[:] = sorted((d for d in dirs if not d.startswith(".")), key=nfc)
                if files_in(root, MEDIA_EXT) or files_in(root, NOTE_EXT):
                    albums.append(root)
            if albums:
                trips.append({"month": mname, "trip": nfc(os.path.basename(tdir)), "trip_path": tdir, "albums": albums})
    return trips


def exif_sample(files, n):
    if not files:
        return []
    step = max(1, len(files) // n)
    sample = files[::step][:n]
    with tempfile.NamedTemporaryFile("w", suffix=".args", delete=False, encoding="utf-8") as fh:
        fh.write("\n".join(sample))
        argfile = fh.name
    try:
        res = subprocess.run(
            ["exiftool", "-n", "-json", "-fast2", "-q", "-q", "-charset", "filename=utf8",
             "-DateTimeOriginal", "-CreateDate", "-GPSLatitude", "-GPSLongitude", "-@", argfile],
            capture_output=True, text=True, timeout=600,
        )
        rows = json.loads(res.stdout or "[]")
    except (subprocess.SubprocessError, json.JSONDecodeError):
        rows = []
    finally:
        os.unlink(argfile)
    out = []
    for r in rows:
        dt = str(r.get("DateTimeOriginal") or r.get("CreateDate") or "")
        date = dt[:10].replace(":", "-") if re.match(r"\d{4}:\d{2}:\d{2}", dt) and not dt.startswith("0000") else None
        lat, lng = r.get("GPSLatitude"), r.get("GPSLongitude")
        ok = isinstance(lat, (int, float)) and isinstance(lng, (int, float)) and (lat or lng)
        out.append({"date": date, "gps": (float(lat), float(lng)) if ok else None})
    return out


def cluster(points):
    cl = []
    for p in points:
        for c in cl:
            if haversine(c["center"], p) <= CLUSTER_KM:
                c["pts"].append(p)
                k = len(c["pts"])
                c["center"] = ((c["center"][0] * (k - 1) + p[0]) / k, (c["center"][1] * (k - 1) + p[1]) / k)
                break
        else:
            cl.append({"center": p, "pts": [p]})
    return sorted(cl, key=lambda c: -len(c["pts"]))


class RateLimited(Exception):
    pass


def http_json(url, attempts=3):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    for i in range(attempts):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                return json.loads(r.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                raise RateLimited(url) from e
            if e.code < 500 or i == attempts - 1:
                raise
            time.sleep(5 * (i + 1))


class Cache:
    def __init__(self, path, refresh=False):
        self.path = path
        try:
            with open(path, encoding="utf-8") as fh:
                self.data = json.load(fh)
        except (OSError, json.JSONDecodeError):
            self.data = {}
        stale = time.time() - self.data.get("site_index_at", 0) > SITE_TTL_S
        if refresh or stale:  # свежие статьи и сверка «рядом» устаревают, геокод — нет
            self.data = {k: v for k, v in self.data.items() if k.startswith("rev:")}

    def get(self, key, fn):
        if key not in self.data:
            try:
                self.data[key] = fn()
            except RateLimited:
                raise
            except Exception as e:  # сеть — не повод ронять инвентарь
                print(f"  ! {key}: {e}", file=sys.stderr)
                return None
            if key == "site_index":
                self.data["site_index_at"] = time.time()
            with open(self.path, "w", encoding="utf-8") as fh:
                json.dump(self.data, fh, ensure_ascii=False)
        return self.data[key]


class Geocoder:
    def __init__(self, cache, enabled):
        self.cache, self.enabled = cache, enabled

    def __call__(self, lat, lng):
        if not self.enabled:
            return None

        def fetch():
            time.sleep(1.1)
            q = urllib.parse.urlencode({"lat": lat, "lon": lng, "format": "jsonv2", "zoom": 17, "accept-language": "ru"})
            d = http_json(f"https://nominatim.openstreetmap.org/reverse?{q}")
            a = d.get("address", {})
            town = a.get("city") or a.get("town") or a.get("village") or a.get("hamlet")
            poi = d.get("name") if d.get("name") and d.get("name") != town else None
            area = None if poi else (a.get("suburb") or a.get("quarter"))
            return ", ".join(x for x in [poi or area, town, a.get("country")] if x)

        try:
            return self.cache.get(f"rev:{lat:.3f},{lng:.3f}", fetch)
        except RateLimited:
            print("  ! Nominatim 429 — геокод выключен до конца прогона", file=sys.stderr)
            self.enabled = False
            return None


def parse_months(value):
    return [int(x) for x in re.findall(r"\d+", str(value or ""))]


def site_index(cache):
    def fetch():
        idx, page = {}, 1
        where = urllib.parse.quote(json.dumps({"publish": 1, "moderation": 1, "user_id": 1}))
        while page < 20:
            d = http_json(f"{API}/travels/?where={where}&perPage=100&page={page}")
            for t in d.get("results", []):
                if str(t.get("userIds")) == "1":
                    idx[str(t["id"])] = {"name": t.get("name"), "slug": t.get("slug"), "year": t.get("year"),
                                         "months": parse_months(t.get("month")),
                                         "created_at": (t.get("created_at") or "")[:10]}
            if not d.get("next"):
                break
            page += 1
            time.sleep(0.5)
        return idx

    return cache.get("site_index", fetch) or {}


def near_site(cache, idx, lat, lng):
    def fetch():
        time.sleep(0.5)
        res = http_json(f"{API}/travels/near-location/?lat={lat:.5f}&lng={lng:.5f}&limit={NEAR_LIMIT}")
        # в кэш — только id и расстояние: ответ несёт статьи целиком
        return [[(r.get("travel") or {}).get("id"), r.get("distance_km")] for r in res.get("results", [])]

    out = []
    for tid, km in cache.get(f"near:{lat:.3f},{lng:.3f}", fetch) or []:
        tid = str(tid)
        if tid not in idx or km is None:
            continue
        meta = idx[tid]
        out.append({"id": int(tid), "name": meta["name"], "slug": meta["slug"], "year": meta["year"],
                    "months": meta["months"], "km": round(km, 1)})
    return out


def is_compilation(m):
    """Подборка или сезонный хаб: без месяцев или три месяца и больше (939, 940)."""
    return not m["months"] or len(m["months"]) >= 3


def read_trip(t, year_dir, sample):
    t["days"] = []
    for alb in t["albums"]:
        media = files_in(alb, MEDIA_EXT)
        rows = exif_sample(media, sample)
        t["days"].append({
            "album": nfc(os.path.relpath(alb, year_dir)),
            "photos": sum(1 for f in media if os.path.splitext(f)[1].lower() in PHOTO_EXT),
            "videos": sum(1 for f in media if os.path.splitext(f)[1].lower() in VIDEO_EXT),
            "screens": sum(1 for f in media if f.lower().endswith(".png")),
            "dates": sorted({r["date"] for r in rows if r["date"]}),
            "folder_date": folder_date(os.path.basename(alb), nfc(os.path.basename(year_dir))),
            "gps": [r["gps"] for r in rows if r["gps"]],
            "notes": [nfc(os.path.relpath(f, year_dir)) for f in files_in(alb, NOTE_EXT)],
        })


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("year_dir")
    ap.add_argument("--out", required=True, help="каталог внутри .codex-temp/")
    ap.add_argument("--year", help="год архива (по умолчанию — имя папки)")
    ap.add_argument("--month", help="только один месяц, как называется папка")
    ap.add_argument("--sample", type=int, default=40, help="кадров на папку для EXIF")
    ap.add_argument("--no-geocode", action="store_true")
    ap.add_argument("--no-site", action="store_true", help="без сверки с сайтом")
    ap.add_argument("--refresh", action="store_true", help="перечитать статьи сайта (кэш геокода остаётся)")
    args = ap.parse_args()

    if not shutil.which("exiftool"):
        sys.exit("ERROR: нужен exiftool (brew install exiftool)")
    year_dir = os.path.abspath(args.year_dir)
    if not os.path.isdir(year_dir):
        sys.exit(f"ERROR: нет папки {year_dir}")
    if ".codex-temp" not in os.path.abspath(args.out).split(os.sep):
        sys.exit("ERROR: --out должен лежать в .codex-temp/ (ignored): в плане есть координаты кадров")
    year = args.year or nfc(os.path.basename(year_dir))
    os.makedirs(args.out, exist_ok=True)
    cache = Cache(os.path.join(args.out, "cache.json"), refresh=args.refresh)
    geocode = Geocoder(cache, not args.no_geocode)
    idx = {} if args.no_site else site_index(cache)
    print(f"сайт: {len(idx)} статей автора 1", file=sys.stderr)

    all_trips = discover(year_dir)
    # 1. Центр дома — по «Дом»-папкам всего года, только в памяти
    home_pts = []
    for t in all_trips:
        if HOME_NAME.match(name_core(t["trip"])):
            for alb in t["albums"]:
                home_pts += [r["gps"] for r in exif_sample(files_in(alb, MEDIA_EXT), 15) if r["gps"]]
    home = None
    if home_pts:
        best = cluster(home_pts)[0]
        if len(best["pts"]) >= 5:
            home = best["center"]
    print(f"дом: {'найден' if home else 'не найден — метки «у дома» не работают'}", file=sys.stderr)
    if home:  # кэш прошлых прогонов не должен хранить точки у дома
        def near_home_key(k):
            m = re.match(r"(rev|near):(-?[\d.]+),(-?[\d.]+)$", k)
            return bool(m) and haversine((float(m.group(2)), float(m.group(3))), home) <= HOME_KM
        cache.data = {k: v for k, v in cache.data.items() if not near_home_key(k)}

    trips = [t for t in all_trips if not args.month or nfc(args.month).lower() == t["month"].lower()]
    plan = []
    for t in trips:
        read_trip(t, year_dir, args.sample)
        pts = [p for d in t["days"] for p in d["gps"]]
        photos = sum(d["photos"] for d in t["days"])
        dates = sorted({x for d in t["days"] for x in d["dates"] + ([d["folder_date"]] if d["folder_date"] else [])})
        flags, skip = [], None
        core = name_core(t["trip"])
        if HOME_NAME.match(core):
            skip = "папка «Дом»"
        elif SKIP_NAME.search(core):
            skip = f"быт: {SKIP_NAME.search(core).group(0).strip(' ,.-')}"
        at_home = near_home = 0.0
        if home and pts:
            at_home = sum(1 for p in pts if haversine(p, home) <= HOME_KM) / len(pts)
            near_home = sum(1 for p in pts if haversine(p, home) <= LOCAL_KM) / len(pts)
        if at_home >= 0.8:
            skip = skip or "кадры у дома"
        elif near_home >= 0.8:
            flags.append("рядом с домом ≤15 км")
        if HOLIDAY_NAME.search(core):
            if near_home >= 0.8:
                skip = skip or "праздник у дома"
            else:
                flags.append("праздник в поездке")
        if 0 < photos < MINOR_PHOTOS:
            flags.append(f"мало кадров (<{MINOR_PHOTOS})")
        private = bool(skip) or at_home >= 0.8
        # Кадры у дома перед выездом и после возвращения не уходят ни в геокод,
        # ни в сверку с сайтом, ни в кэш, ни в план — даже когда их меньше 80 %.
        away = [p for p in pts if not home or haversine(p, home) > HOME_KM]
        places, matches = [], {}
        if not private:
            for c in cluster(away)[:6]:
                lat, lng = c["center"]
                if home and haversine((lat, lng), home) <= HOME_KM:
                    continue
                site = [] if args.no_site else near_site(cache, idx, lat, lng)
                for s in site:
                    if s["id"] not in matches or s["km"] < matches[s["id"]]["km"]:
                        matches[s["id"]] = s
                places.append({"lat": round(lat, 3), "lng": round(lng, 3), "frames": len(c["pts"]),
                               "place": geocode(lat, lng)})
        close = sorted((m for m in matches.values() if m["km"] <= SAME_PLACE_KM), key=lambda m: m["km"])
        trip_months = {int(x[5:7]) for x in dates if x[:4] == str(year)}
        hubs = [m for m in close if is_compilation(m)]
        same_trip = [m for m in close if m not in hubs and str(m["year"]) == str(year) and set(m["months"]) & trip_months]
        if hubs:  # две ближайшие: в Кракове рядом с любой точкой полдесятка подборок
            flags.append("в подборках " + ", ".join(str(m["id"]) for m in hubs[:2]))
        if skip:
            hint = "skip"
        elif not pts:
            hint = "no-gps"
        elif same_trip:
            hint = f"exists-same-trip {same_trip[0]['id']}"
        elif any(m not in hubs for m in close):
            hint = "same-place-earlier"
        else:
            hint = "new"
        if hint in ("new", "same-place-earlier") and "рядом с домом ≤15 км" in flags and photos < MINOR_PHOTOS:
            hint = "minor-local"
        plan.append({
            "month": t["month"], "trip": t["trip"], "path": t["trip_path"],
            "dates": [dates[0], dates[-1]] if dates else [],
            "photos": photos,
            "videos": sum(d["videos"] for d in t["days"]),
            "screens": sum(d["screens"] for d in t["days"]),
            "days": [{k: d[k] for k in ("album", "photos", "videos", "dates", "folder_date")} for d in t["days"]],
            "flags": flags, "skip_reason": skip, "places": places,
            "owner_files": sorted({n for d in t["days"] for n in d["notes"]}),
            "site_matches": sorted(matches.values(), key=lambda m: m["km"])[:5],
            "hint": hint, "decision": None, "owner_questions": [],
            "_center": cluster(away)[0]["center"] if away and not private else None,
        })

    # 2. Соседние строки: поездка через границу месяцев или два захода в одно место
    neighbours = {i: [] for i in range(len(plan))}
    for i, a in enumerate(plan):
        for j in range(i + 1, len(plan)):
            b = plan[j]
            if a["_center"] and b["_center"] and haversine(a["_center"], b["_center"]) <= SAME_PLACE_KM:
                neighbours[i].append(f"«{b['trip']}» ({b['month']})")
                neighbours[j].append(f"«{a['trip']}» ({a['month']})")
    for i, near in neighbours.items():
        if near:
            more = f" и ещё {len(near) - 2}" if len(near) > 2 else ""
            plan[i]["flags"].append("рядом со строками " + ", ".join(near[:2]) + more)
    for p in plan:
        p.pop("_center")

    with open(os.path.join(args.out, "plan.json"), "w", encoding="utf-8") as fh:
        json.dump({"year": year, "source": year_dir, "trips": plan}, fh, ensure_ascii=False, indent=1)

    order = {}
    for p in plan:
        order.setdefault(p["month"], []).append(p)
    lines = [f"# План статей {year}", "",
             f"Источник: `{year_dir}`. Подсказка — не решение: колонку «Решение» заполняет "
             "оркестратор по `references/year-batch.md`.", "",
             "Подсказки: new — своей статьи в ≤5 км нет; exists-same-trip <id> — статья этого года "
             "с теми же месяцами в ≤5 км; same-place-earlier — место описано в другой поездке; "
             "minor-local — короткая прогулка у дома; skip — дом, быт, ТЦ, праздник у дома; "
             "no-gps — сверять по имени папки и кадрам. «в подборках <id>» — место есть в хабе или "
             "сезонной подборке, поездку она не покрывает. «рядом со строками» — другая папка года в ≤5 км: "
             "одна поездка через границу месяцев или второй заход в то же место.", ""]
    for month in sorted(order, key=lambda m: month_num(m) or 99):
        lines += [f"## {month}", "",
                  "| Поездка | Даты | Фото/видео | Места (кадров) | Свои статьи рядом | Подсказка | Решение |",
                  "|---|---|---|---|---|---|---|"]
        for p in order[month]:
            places = "; ".join("{} ({})".format(x["place"] or "{},{}".format(x["lat"], x["lng"]), x["frames"])
                               for x in p["places"][:3]) or "—"
            site = "; ".join(f"{m['id']} «{(m['name'] or '')[:40]}» {m['km']} км, {m['year'] or '—'}"
                             for m in p["site_matches"][:3]) or "—"
            notes = [p["skip_reason"]] if p["skip_reason"] else []
            notes += p["flags"]
            if p["owner_files"]:
                notes.append("файлы: " + ", ".join(os.path.basename(n) for n in p["owner_files"][:4]))
            dates = " – ".join(dict.fromkeys(p["dates"])) or "—"
            extra = f" ({'; '.join(notes)})" if notes else ""
            lines.append(f"| {p['trip']} | {dates} | {p['photos']}/{p['videos']} | {places} | {site} | {p['hint']}{extra} | |")
        lines.append("")
    with open(os.path.join(args.out, "PLAN.md"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))
    print(f"готово: {args.out}/PLAN.md, {len(plan)} поездок", file=sys.stderr)


if __name__ == "__main__":
    main()
