#!/usr/bin/env python3
"""Точечные правки проекта Filmora (.wfp) владелицы: громкость клипов, приглушение музыки под речью, подмена файла.

python3 wfp_patch.py <вход.wfp> <выход.wfp> <правки.json>

Вход только читается, выход — новый файл (перезапись запрещена). Правки — список:
  {"op": "gain",  "track": 1, "start": 92.5, "db": -3.5}
      клипу дорожки track, начинающемуся в start (±0,05 с), добавить db к VolumeGain.
  {"op": "duck",  "track": 2, "start": 100.5, "from": 100.5, "to": 143.2, "db": -6.5, "ramp": 1.0}
      клип режется на «до / спуск / тише / подъём / после»: спуск и подъём — по 5 соседних кусков с шагом
      громкости, поэтому скачка не слышно; уровень меняется только на [from, to]. Затухания клипа
      остаются у первого и последнего куска. Если from попадает в затухание входа клипа, приглушение
      идёт с начала клипа вместе с этим затуханием; если to — в затухание выхода, до конца клипа
      (хвост перекрёстного перехода не остаётся громким над первой фразой).
  {"op": "relink", "from": "/старый/файл.mp4", "to": "/новый/файл.mp4"}
      все клипы, ресурс таймлайна и запись медиатеки переводятся на новый файл с тем же отсчётом
      времени (копия размытия той же длины). Кеш mediainfo.db не трогается: Filmora прочитает файл заново.
Времена — секунды таймлайна. Номера дорожек — как у filmora_edl.py (индекс в trackInfos).
В конце печатается, что сделано; правка, не нашедшая клип, — ошибка, файл не пишется.
"""
import base64
import copy
import hashlib
import json
import os
import subprocess
import sys
import unicodedata
import uuid
import zipfile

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


def norm(p):
    return unicodedata.normalize("NFC", p.replace("file:/", "/", 1)).lstrip("/")


def file_url(p):
    return "file:/" + p if p.startswith("/") else p


def relink(doc, tl, medias, e, log):
    old, new = e["from"], e["to"]
    if not os.path.exists(new):
        raise SystemExit(f"нет файла {new}")
    n = 0
    for tr in tl["trackInfos"]:
        for c in tr.get("clipList", []):
            if norm(c.get("filename", "")) == norm(old):
                old_raw = c["filename"].replace("file:/", "/", 1)
                c["filename"] = file_url(new)
                for u in c.get("userData") or []:
                    if u.get("key") in (73, 74):  # пути в userData, как make_wfp.bind_file
                        sv = base64.b64decode(u["data"]).decode("utf-8", "replace")
                        if old_raw in sv:
                            raw = sv.replace(old_raw, new).encode()
                            u["data"], u["size"] = base64.b64encode(raw).decode(), len(raw)
                    if u.get("key") == 50:
                        raw = os.path.splitext(os.path.basename(new))[0].encode()
                        u["data"], u["size"] = base64.b64encode(raw).decode(), len(raw)
                n += 1
    pr = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                                    "stream=bit_rate,nb_frames,r_frame_rate:format=bit_rate,duration", "-of", "json", new],
                                   capture_output=True, text=True).stdout)
    vs, fm = (pr.get("streams") or [{}])[0], pr.get("format", {})
    ext = os.path.splitext(new)[1].lower()
    donor = next((r for r in doc.get("resources") or [] if isinstance(r, dict)
                  and os.path.splitext(r.get("filename", ""))[1].lower() == ext), None)
    for r in doc.get("resources") or []:
        if isinstance(r, dict) and norm(r.get("filename", "")) == norm(old):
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
                v["streamLength"] = r["mediaLength"]
                if vs.get("nb_frames"):
                    v["totalFrames"] = int(vs["nb_frames"])
                if vs.get("r_frame_rate") and "/" in vs["r_frame_rate"]:
                    num, den = vs["r_frame_rate"].split("/")
                    v["frameRate"] = {"den": int(den), "num": int(num)}
                v["cameraMaker"], v["cameraModel"] = "", ""
    if n == 0:
        raise SystemExit(f"в таймлайне нет клипов файла {old}")
    st = os.stat(new)
    with open(new, "rb") as f:
        md5 = hashlib.md5(f.read(1 << 20) + str(st.st_size).encode()).hexdigest()
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", new],
                               capture_output=True, text=True).stdout.strip())
    hit = 0
    for it in medias["media_items"].values():
        if isinstance(it, dict) and norm(it.get("download_url", "")) == norm(old):
            it.update(download_url=new, name=os.path.splitext(os.path.basename(new))[0], src_md5=md5,
                      media_length=round(dur * 1000) * 10_000)
            hit += 1
    log.append(f"relink {os.path.basename(old)} → {os.path.basename(new)}: клипов {n}, записей медиатеки {hit}")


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
            set_p(c, "audio/effect/volume", "VolumeGain", round(g + float(e["db"]), 2), 2)
            log.append(f"gain дорожка {e['track']} {e['start']:.1f} с: {g:+.1f} → {g + float(e['db']):+.1f} дБ")
        elif e["op"] == "duck":
            duck(tl, e, extra_map, log)
        elif e["op"] == "relink":
            relink(doc, tl, medias, e, log)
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
