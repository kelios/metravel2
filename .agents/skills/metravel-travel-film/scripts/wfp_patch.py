#!/usr/bin/env python3
"""Точечные правки проекта Filmora (.wfp) владелицы: громкость клипов, приглушение музыки под речью, подмена файла.

python3 wfp_patch.py <вход.wfp> <выход.wfp> <правки.json>

Вход только читается, выход — новый файл (перезапись запрещена). Правки — список:
  {"op": "gain",  "track": 1, "start": 92.5, "db": -3.5}
      клипу дорожки track, начинающемуся в start (±0,05 с), добавить db к VolumeGain.
  {"op": "gain",  "track": 1, "start": 92.5, "total_db": -9.0}
      абсолютная громкость клипа: нормализация Filmora (LoudnessGain) выключается, вся громкость — в VolumeGain.
      Внутри клипа Filmora считает VolumeGain → упор в 0 dBFS → LoudnessGain: при LoudnessGain 0,25 и VolumeGain +10
      музыка упиралась и в экспорте выходила на 1–7,7 дБ тише расчёта (v23e серии 1, 07.12). Одна ступень — без упора,
      если пик клипа после неё ниже 0 dBFS (wfp_level.py держит ≤ −7).
  {"op": "duck",  "track": 2, "start": 100.5, "from": 100.5, "to": 143.2, "db": -6.5, "ramp": 1.0}
      клип режется на «до / спуск / тише / подъём / после»: спуск и подъём — по 5 соседних кусков с шагом
      громкости, поэтому скачка не слышно; уровень меняется только на [from, to]. Затухания клипа
      остаются у первого и последнего куска. Если from попадает в затухание входа клипа, приглушение
      идёт с начала клипа вместе с этим затуханием; если to — в затухание выхода, до конца клипа
      (хвост перекрёстного перехода не остаётся громким над первой фразой).
  {"op": "relink", "from": "/старый/файл.mp4", "to": "/новый/файл.mp4", "offset": 0.0}
      все клипы, ресурс таймлайна и запись медиатеки переводятся на новый файл. Без offset отсчёт времени
      тот же (копия размытия той же длины). offset (с) — время 0 старого файла в новом: копия-окно
      возвращается на исходник или основу (номера_sN.json: offset = a), у каждого клипа inPoint/outPoint
      и speed.offset/offsetEnd сдвигаются на offset; клип, вышедший за длину нового файла, — ошибка.
      Описание ресурса (кодек, размер, поворот, кадры, длина, звук) пересчитывается по новому файлу:
      копии — HEVC без поворота, исходник может быть H.264 4:2:2 или MOV телефона с поворотом.
      Запись медиатеки без клипов на таймлайне тоже переводится (копия лежала в медиатеке про запас).
      Кеш mediainfo.db не трогается: Filmora прочитает файл заново.
      "clips": [{"track": 7, "start": 1687.03}] — перевести только эти клипы: у нового файла свои ресурс и запись
      медиатеки, остальные клипы и звук остаются на исходнике. Так ставится короткая копия размытия на один отрезок
      длинного файла (копия с момента 440 с исходника — offset -440).
  {"op": "slip",  "track": 11, "start": 976.6, "src_in": 190.47}
      клип стоит на месте, меняется только момент исходника: окошко рассказчика ставится на те слова, что звучат
      (владелица сдвинула перебивку вместе с окошком — губы ушли от речи на 4–13 с, s3 v23, 22.12).
  {"op": "trim",  "track": 2, "start": 1734.4, "end": 1748.37}
      конец клипа раньше (музыка длиннее картинки = чёрный хвост в экспорте). Только укорачивает.
  {"op": "remove", "track": 13, "start": 804.77, "name": "место Хельская коса"}
      убрать клип с дорожки (плашка осталась после удалённой перебивки). name — подстрока имени файла, сверка обязательна;
      на главной дорожке видео не применять: останется дыра.
Времена — секунды таймлайна. Номера дорожек — как у filmora_edl.py (индекс в trackInfos).
В конце печатается, что сделано; правка, не нашедшая клип, — ошибка, файл не пишется.
"""
import base64
import copy
import hashlib
import json
import math
import os
import subprocess
import sys
import unicodedata
import uuid
import zipfile
from urllib.parse import unquote

U = 1e7
FPS = 30.0


def enc(o):
    return json.dumps(o, ensure_ascii=False, separators=(",", ":"))


def dashed_id():
    h = uuid.uuid4().hex.upper()
    return "-".join(h[i:i + 2] for i in range(0, 32, 2))


def snap(t):
    return round(t * FPS) / FPS


def tk(t):
    return int(round(t * U))


def params(c, eid):
    for ch in c.get("effectChainList", []):
        for e in ch.get("effectList", []):
            if e.get("id") == eid:
                return e
    return None


def get_p(c, eid, name, default=None):
    e = params(c, eid)
    for p in (e or {}).get("paramList", []):
        if p["name"] == name:
            return p["fxParam"].get("unValue")
    return default


def set_p(c, eid, name, value, ptype):
    e = params(c, eid)
    if e is None:
        raise SystemExit(f"у клипа нет эффекта {eid}")
    ps = e.setdefault("paramList", [])
    p = next((p for p in ps if p["name"] == name), None)
    if p:
        p["fxParam"]["unValue"] = value
    else:
        ps.append({"name": name, "fxParam": {"paramType": ptype, "unValue": value}})


def total_db(c):
    """Громкость клипа в дБ, как её слышит Filmora без упора: LoudnessGain (если включена) × VolumeGain."""
    g = float(get_p(c, "audio/effect/volume", "VolumeGain", 0.0) or 0.0)
    if get_p(c, "audio/effect/volume", "LoudnessGainEnable") and get_p(c, "audio/effect/volume", "LoudnessGain") is not None:
        lg = float(get_p(c, "audio/effect/volume", "LoudnessGain"))
        g += 20 * math.log10(lg) if lg > 0 else -120.0
    return g


def renew(c):
    """Новый thisUId и группа (userData key 3) — как make_wfp.renew_ids для верхнего клипа без связи с видео."""
    c["thisUId"] = str(uuid.uuid4())
    gid = dashed_id()
    for u in c.get("userData") or []:
        if u.get("key") == 3 and u.get("size", 0) >= 47:
            raw = gid.encode().ljust(u["size"], b"\0")
            u["data"] = base64.b64encode(raw).decode()
    return gid


def ud_str(c, key):
    for u in c.get("userData") or []:
        if u.get("key") == key:
            return base64.b64decode(u["data"]).rstrip(b"\0").decode("utf-8", "replace")
    return None


def piece(c, a, b, db_add, keep_in, keep_out, extra_map):
    """Кусок клипа c на [a, b] таймлайна с прибавкой громкости db_add."""
    n = copy.deepcopy(c)
    t0 = c["tlBegin"] / U
    s0 = c["inPoint"] / U
    n["tlBegin"], n["tlEnd"] = tk(a), tk(b)
    n["inPoint"], n["outPoint"] = tk(s0 + a - t0), tk(s0 + b - t0)
    if isinstance(n.get("speed"), dict):
        n["speed"]["offset"] = round(s0 + a - t0, 7)
        n["speed"]["offsetEnd"] = round(s0 + b - t0, 7)
    g = float(get_p(c, "audio/effect/volume", "VolumeGain", 0.0) or 0.0)
    set_p(n, "audio/effect/volume", "VolumeGain", round(g + db_add, 2), 2)
    for name, keep in (("FadeInTime", keep_in), ("FadeOutTime", keep_out)):
        f = float(get_p(c, "audio/effect/fade", name, 0.0) or 0.0)
        if not keep:
            set_p(n, "audio/effect/fade", name, 0.0, 3)
        elif f > b - a:  # затухание не длиннее куска
            set_p(n, "audio/effect/fade", name, round(b - a, 3), 3)
    gid = renew(n)
    mid = ud_str(c, 10)
    if mid:
        extra_map[gid] = {"mediaId": mid, "subClips": {}}
    return n


def find_clip(tl, track, start):
    cl = tl["trackInfos"][track].get("clipList", [])
    hit = [c for c in cl if abs(c["tlBegin"] / U - start) <= 0.05]
    if len(hit) != 1:
        raise SystemExit(f"дорожка {track}: клип с началом {start} с не найден однозначно ({len(hit)})")
    return cl, hit[0]


def duck(tl, e, extra_map, log):
    cl, c = find_clip(tl, e["track"], e["start"])
    t0, t1 = c["tlBegin"] / U, c["tlEnd"] / U
    fi = float(get_p(c, "audio/effect/fade", "FadeInTime", 0.0) or 0.0)
    fo = float(get_p(c, "audio/effect/fade", "FadeOutTime", 0.0) or 0.0)
    # затухания клипа (часто это перекрёстный переход на соседнюю дорожку) не режутся: спуск/подъём — только
    # между ними, первый кусок держит FadeIn, последний — FadeOut; приглушение, заходящее в затухание,
    # тянется до края клипа и приглушает затухание целиком
    lo, hi = snap(t0 + fi) if fi > 0 else t0, snap(t1 - fo) if fo > 0 else t1
    a, b, d = max(lo, snap(e["from"])), min(hi, snap(e["to"])), float(e["db"])
    if e["from"] < lo:  # начало приглушения внутри затухания входа — приглушаем вместе с ним
        a = t0
    if e["to"] > hi:  # конец внутри затухания выхода — до конца клипа
        b = t1
    if b - a < 0.5:
        raise SystemExit(f"duck {t0:.1f} с: после затуханий клипа на приглушение осталось {b - a:.2f} с")
    ramp = float(e.get("ramp", 1.0))
    steps = 5
    cuts = []  # (начало, конец, прибавка дБ)
    ra = max(lo, snap(a - ramp)) if a > t0 else a
    rb = min(hi, snap(b + ramp)) if b < t1 else b
    if ra > t0:
        cuts.append((t0, ra, 0.0))
    if a > ra:
        for i in range(steps):
            x0, x1 = snap(ra + (a - ra) * i / steps), snap(ra + (a - ra) * (i + 1) / steps)
            if x1 > x0:
                cuts.append((x0, x1, d * (i + 1) / (steps + 1)))
    cuts.append((a, b, d))
    if rb > b:
        for i in range(steps):
            x0, x1 = snap(b + (rb - b) * i / steps), snap(b + (rb - b) * (i + 1) / steps)
            if x1 > x0:
                cuts.append((x0, x1, d * (steps - i) / (steps + 1)))
    if t1 > rb:
        cuts.append((rb, t1, 0.0))
    cuts = [x for x in cuts if x[1] - x[0] >= 1.5 / FPS]  # обрезки короче кадра от округления — прочь
    for k in range(1, len(cuts)):  # стык в стык после удаления обрезков
        cuts[k] = (cuts[k - 1][1], cuts[k][1], cuts[k][2])
    cuts[0] = (t0, cuts[0][1], cuts[0][2])
    cuts[-1] = (cuts[-1][0], t1, cuts[-1][2])
    new = [piece(c, x0, x1, dd, k == 0, k == len(cuts) - 1, extra_map) for k, (x0, x1, dd) in enumerate(cuts)]
    i = cl.index(c)
    cl[i:i + 1] = new
    log.append(f"duck дорожка {e['track']} {t0:.1f}–{t1:.1f} с: {d:+.1f} дБ на {a:.1f}–{b:.1f} с, кусков {len(new)}")


def set_src(c, a, b):
    """Отрезок исходника клипа [a, b] с: in/out и такие же offset/offsetEnd скорости."""
    c["inPoint"], c["outPoint"] = tk(a), tk(b)
    if isinstance(c.get("speed"), dict):
        c["speed"]["offset"], c["speed"]["offsetEnd"] = round(a, 7), round(b, 7)


def slip(tl, e, log):
    _, c = find_clip(tl, e["track"], e["start"])
    was, new, length = c["inPoint"] / U, float(e["src_in"]), (c["outPoint"] - c["inPoint"]) / U
    if new < 0:
        raise SystemExit(f"slip {e['start']}: src_in меньше нуля")
    path = "/" + unquote(c["filename"]).split(":", 1)[-1].lstrip("/")
    dur = float(probe(path)["fmt"].get("duration") or 0)
    if new + length > dur + 1.0 / FPS:
        raise SystemExit(f"slip {e['start']}: {new + length:.2f} с дальше конца файла ({dur:.2f} с)")
    set_src(c, new, new + length)
    log.append(f"slip дорожка {e['track']} {e['start']:.1f} с: исходник с {was:.2f} → {new:.2f} с")


def trim(tl, e, log):
    _, c = find_clip(tl, e["track"], e["start"])
    t0, t1, b = c["tlBegin"] / U, c["tlEnd"] / U, snap(e["end"])
    if not t0 < b < t1:
        raise SystemExit(f"trim {e['start']}: новый конец {b:.2f} вне клипа {t0:.2f}–{t1:.2f}")
    set_src(c, c["inPoint"] / U, c["outPoint"] / U - (t1 - b))
    c["tlEnd"] = tk(b)
    log.append(f"trim дорожка {e['track']} {t0:.1f} с: конец {t1:.2f} → {b:.2f} с")


def remove(tl, e, log):
    cl, c = find_clip(tl, e["track"], e["start"])
    name = os.path.basename(unquote(c["filename"]))
    if unicodedata.normalize("NFC", e["name"]) not in unicodedata.normalize("NFC", name):
        raise SystemExit(f"remove {e['start']}: на дорожке {e['track']} стоит «{name}», а не «{e['name']}»")
    cl.remove(c)
    log.append(f"remove дорожка {e['track']} {c['tlBegin'] / U:.1f}–{c['tlEnd'] / U:.1f} с: {name}")


def norm(p):
    return unicodedata.normalize("NFC", p.replace("file:/", "/", 1)).lstrip("/")


def file_url(p):
    return "file:/" + p if p.startswith("/") else p


def probe(path):
    """Видео- и аудиопотоки файла для описания ресурса (как make_wfp_plan.probe)."""
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries",
                        "stream=index,codec_type,codec_name,width,height,r_frame_rate,nb_frames,duration,bit_rate,sample_rate,channels"
                        ":stream_side_data=rotation:format=duration,bit_rate", "-of", "json", path], capture_output=True, text=True)
    j = json.loads(r.stdout or "{}")
    vs = [s for s in j.get("streams", []) if s.get("codec_type") == "video" and s.get("codec_name") != "mjpeg"]
    au = [s for s in j.get("streams", []) if s.get("codec_type") == "audio"]
    rot = 0
    for sd in (vs[0].get("side_data_list") or []) if vs else []:
        if "rotation" in sd:
            rot = int(round(float(sd["rotation"])))
    return {"v": vs[0] if vs else {}, "a": au[0] if au else None, "fmt": j.get("format", {}), "rot": rot}


FOURCC = {"h264": 875967048, "hevc": 1129727304}           # vidStreamInfo.fourCC: avc1 / HVC1 (как make_wfp_plan)
ROT = {0: 0, -90: 1, 270: 1, -180: 2, 180: 2, 90: 3, -270: 3}   # поворот дисплея → код Filmora


def clone_source(doc, medias, old, new, made):
    """Свои ресурс и запись медиатеки для файла new по образцу old (relink с clips). Уже есть — не дублирует."""
    if not any(isinstance(r, dict) and norm(r.get("filename", "")) == norm(new) for r in doc["resources"]):
        r = copy.deepcopy(next(r for r in doc["resources"] if isinstance(r, dict) and norm(r.get("filename", "")) == norm(old)))
        r["sourceUuid"], r["filename"] = str(uuid.uuid4()), file_url(new)
        doc["resources"].append(r)
    items = medias["media_items"]
    if not any(isinstance(i, dict) and norm(i.get("download_url", "")) == norm(new) for i in items.values()):
        i = copy.deepcopy(next(i for i in items.values() if isinstance(i, dict) and norm(i.get("download_url", "")) == norm(old)))
        i["id"], i["download_url"] = dashed_id(), new
        items[i["id"]] = i
        made.append(i)


def relink(doc, tl, medias, extra, e, log):
    old, new = e["from"], e["to"]
    off = float(e.get("offset", 0.0) or 0.0)
    if not os.path.exists(new):
        raise SystemExit(f"нет файла {new}")
    pr = probe(new)
    new_dur = float(pr["fmt"].get("duration") or 0)
    only, only_items = None, []
    if e.get("clips"):
        only = [find_clip(tl, q["track"], q["start"])[1] for q in e["clips"]]
        for c in only:
            if norm(c.get("filename", "")) != norm(old):
                raise SystemExit(f"relink {c['tlBegin'] / U:.1f} с: стоит {os.path.basename(unquote(c['filename']))}, а не {os.path.basename(old)}")
        clone_source(doc, medias, old, new, only_items)
    fresh = new if only else old                          # чьё описание пересчитать: своей копии или подменённого файла
    n, moved = 0, []
    for tr in tl["trackInfos"]:
        for c in tr.get("clipList", []):
            if norm(c.get("filename", "")) == norm(old) and (only is None or any(c is q for q in only)):
                moved.append(c)
                if off:                                   # копия-окно → исходник: тот же момент, время со сдвигом окна
                    a, b = c["inPoint"] / U + off, c["outPoint"] / U + off
                    if a < -1e-3 or b > new_dur + 1.0 / FPS:
                        raise SystemExit(f"relink {os.path.basename(old)} +{off} с: клип {a:.2f}–{b:.2f} с вне "
                                         f"{os.path.basename(new)} ({new_dur:.2f} с)")
                    c["inPoint"], c["outPoint"] = tk(max(0.0, a)), tk(b)
                    if isinstance(c.get("speed"), dict):
                        c["speed"]["offset"] = round(c["speed"].get("offset", 0.0) + off, 7)
                        c["speed"]["offsetEnd"] = round(c["speed"].get("offsetEnd", 0.0) + off, 7)
                old_raw = "/" + c["filename"].split(":", 1)[-1].lstrip("/")   # file://Volumes/… → /Volumes/…
                c["filename"] = file_url(new)
                for u in c.get("userData") or []:
                    if u.get("key") in (73, 74):  # пути в userData, как make_wfp.bind_file (имена на диске бывают NFD)
                        sv = base64.b64decode(u["data"]).decode("utf-8", "replace")
                        for o_ in {old_raw, unicodedata.normalize("NFC", old_raw), unicodedata.normalize("NFD", old_raw)}:
                            if o_ in sv:
                                raw = sv.replace(o_, new).encode()
                                u["data"], u["size"] = base64.b64encode(raw).decode(), len(raw)
                                break
                    if u.get("key") == 50:
                        raw = os.path.splitext(os.path.basename(new))[0].encode()
                        u["data"], u["size"] = base64.b64encode(raw).decode(), len(raw)
                n += 1
    vs, fm = pr["v"], pr["fmt"]
    # исходник уже есть в проекте (его кусок стоит на таймлайне или лежит в медиатеке): клипы переходят на его ресурс
    # и запись медиатеки, ресурс и запись копии убираются — без двойников одного файла
    res_new = next((r for r in doc.get("resources") or [] if isinstance(r, dict) and norm(r.get("filename", "")) == norm(new)), None)
    if res_new is not None:
        old_ids = {c.get("sourceUuid") for c in moved}
        for c in moved:
            c["sourceUuid"] = res_new["sourceUuid"]
        still = {c.get("sourceUuid") for t_ in tl["trackInfos"] for c in t_.get("clipList", [])}
        doc["resources"] = [r for r in doc["resources"] if not (isinstance(r, dict) and norm(r.get("filename", "")) == norm(old)
                                                              and r.get("sourceUuid") in old_ids - still)]
    item_new = next((it for it in medias["media_items"].values() if isinstance(it, dict)
                     and norm(it.get("download_url", "")) == norm(new)), None)
    if item_new is not None:
        cmap = (extra or {}).get("mediaClipsMapInfo", {})
        for c in moved:
            for u in c.get("userData") or []:
                if u.get("key") == 10:
                    raw = item_new["id"].encode().ljust(u.get("size", 47), b"\0")[:max(u.get("size", 47), len(item_new["id"]))]
                    u["data"] = base64.b64encode(raw).decode()
            gid = ud_str(c, 3)
            if gid and gid in cmap:
                cmap[gid]["mediaId"] = item_new["id"]
        txt = enc(medias["media_structure"]) + enc(cmap) if "media_structure" in medias else enc(cmap)
        for k in [k for k, it in medias["media_items"].items() if only is None and isinstance(it, dict) and norm(it.get("download_url", "")) == norm(old)]:
            if k not in txt:                               # запись копии больше никто не держит — убрать
                del medias["media_items"][k]
    ext = os.path.splitext(new)[1].lower()
    donor = next((r for r in doc.get("resources") or [] if isinstance(r, dict)
                  and os.path.splitext(r.get("filename", ""))[1].lower() == ext), None)
    for r in doc.get("resources") or []:
        if isinstance(r, dict) and norm(r.get("filename", "")) == norm(fresh):
            r["filename"] = file_url(new)  # sourceUuid остаётся: клипы ссылаются на ресурс по нему
            r["mediaLength"] = round(float(fm.get("duration", 0)) * U)
            if fm.get("bit_rate"):
                r["bitRate"] = int(fm["bit_rate"])
            if donor is not None and "fourCC" in donor:
                r["fourCC"] = donor["fourCC"]  # контейнер: у .mp4 и .MOV свой код
            r["modifyDate"] = int(os.stat(new).st_mtime)
            for v in r.get("vidStreamInfo") or []:
                if vs.get("bit_rate"):
                    v["bitRate"] = int(vs["bit_rate"])
                v["streamLength"] = round(float(vs.get("duration") or fm.get("duration") or 0) * U)
                if vs.get("nb_frames"):
                    v["totalFrames"] = int(vs["nb_frames"])
                if vs.get("r_frame_rate") and "/" in vs["r_frame_rate"]:
                    num, den = vs["r_frame_rate"].split("/")
                    v["frameRate"] = {"den": int(den), "num": int(num)}
                if vs.get("width"):                # копия могла быть другого кодека и размера, исходник телефона — с поворотом
                    v.update(width=int(vs["width"]), height=int(vs["height"]), xRatio=int(vs["width"]), yRatio=int(vs["height"]),
                             rotation=ROT.get(pr["rot"], 0))
                if vs.get("codec_name") in FOURCC:
                    v["fourCC"] = FOURCC[vs["codec_name"]]
                v["cameraMaker"], v["cameraModel"] = "", ""
    st = os.stat(new)
    with open(new, "rb") as f:
        md5 = hashlib.md5(f.read(1 << 20) + str(st.st_size).encode()).hexdigest()
    dur = new_dur
    hit = 1 if item_new is not None else 0
    for it in medias["media_items"].values():
        if isinstance(it, dict) and (any(it is q for q in only_items) if only else norm(it.get("download_url", "")) == norm(old)):
            it.update(download_url=new, name=os.path.splitext(os.path.basename(new))[0], src_md5=md5,
                      media_length=round(dur * 1000) * 10_000)
            hit += 1
    if n == 0 and hit == 0:
        raise SystemExit(f"в проекте нет клипов и записей медиатеки файла {old}")
    log.append(f"relink {os.path.basename(old)} → {os.path.basename(new)}" + (f" {off:+g} с" if off else "")
               + f": клипов {n}" + (" — только они, остальные на исходнике" if only else
                                    (", ресурс исходника из проекта" if res_new is not None else "")
                                    + (", запись медиатеки исходника из проекта" if item_new is not None else f", записей медиатеки {hit}")))


def main():
    src, out, edits = sys.argv[1:4]
    if os.path.exists(out):
        raise SystemExit(f"файл уже существует, перезапись запрещена: {out}")
    ops = json.load(open(edits, encoding="utf-8"))
    z = zipfile.ZipFile(src)
    tl_name = max((n for n in z.namelist() if n.endswith("timeline.wesproj")), key=lambda n: z.getinfo(n).file_size)
    ex_name = tl_name.replace("timeline.wesproj", "extra.json")
    doc = json.loads(z.read(tl_name))
    extra = json.loads(z.read(ex_name)) if ex_name in z.namelist() else None
    medias = json.loads(z.read("ProjectFolder/Medias/medias_info.json"))
    tl = next((t for t in doc["timelineInfos"] if t["timelineId"] == doc.get("currentTimelineId")), doc["timelineInfos"][0])
    extra_map, log = {}, []
    for e in ops:
        if e["op"] == "gain":
            _, c = find_clip(tl, e["track"], e["start"])
            g = float(get_p(c, "audio/effect/volume", "VolumeGain", 0.0) or 0.0)
            if "total_db" in e:
                was = total_db(c)
                if get_p(c, "audio/effect/volume", "LoudnessGainEnable") is not None:
                    set_p(c, "audio/effect/volume", "LoudnessGainEnable", False, 1)
                set_p(c, "audio/effect/volume", "VolumeGain", round(float(e["total_db"]), 2), 2)
                log.append(f"gain дорожка {e['track']} {e['start']:.1f} с: {was:+.1f} → {float(e['total_db']):+.1f} дБ (без нормализации)")
            else:
                set_p(c, "audio/effect/volume", "VolumeGain", round(g + float(e["db"]), 2), 2)
                log.append(f"gain дорожка {e['track']} {e['start']:.1f} с: {g:+.1f} → {g + float(e['db']):+.1f} дБ")
        elif e["op"] == "duck":
            duck(tl, e, extra_map, log)
        elif e["op"] == "slip":
            slip(tl, e, log)
        elif e["op"] == "trim":
            trim(tl, e, log)
        elif e["op"] == "remove":
            remove(tl, e, log)
        elif e["op"] == "relink":
            relink(doc, tl, medias, extra, e, log)
        else:
            raise SystemExit(f"неизвестная правка {e['op']}")
    if extra is not None and extra_map:
        extra.setdefault("mediaClipsMapInfo", {}).update(extra_map)
    info = json.loads(z.read("ProjectFolder/project_info.json"))
    name = os.path.splitext(os.path.basename(out))[0]
    old_guid, guid = info.get("project_guid", ""), dashed_id()  # свой guid, как make_wfp: копия не путается с проектом владелицы
    info.update(project_file_name=name, project_guid=guid, proj_zip_save_path=os.path.abspath(out))
    if old_guid and info.get("proj_cover_proj_path"):
        info["proj_cover_proj_path"] = info["proj_cover_proj_path"].replace(old_guid, guid)
    tmp = out + ".part"
    with zipfile.ZipFile(tmp, "w") as w:
        for zi in z.infolist():
            if zi.filename == tl_name:
                data = enc(doc).encode()
            elif zi.filename == ex_name and extra is not None:
                data = enc(extra).encode()
            elif zi.filename == "ProjectFolder/Medias/medias_info.json":
                data = enc(medias).encode()
            elif zi.filename == "ProjectFolder/project_info.json":
                data = json.dumps(info, ensure_ascii=False, indent=4).encode()
            else:
                data = z.read(zi)
            w.writestr(zi, data)
    os.replace(tmp, out)
    print("\n".join(log))
    print("записано:", out)


if __name__ == "__main__":
    main()
