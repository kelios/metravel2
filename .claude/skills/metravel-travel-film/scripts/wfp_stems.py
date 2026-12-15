#!/usr/bin/env python3
"""Дорожки звука из проекта Filmora (.wfp): музыка, голос за кадром, живой звук и шумы отдельно.

Нужен, когда владелица смонтировала серию в Filmora сама: у экспорта нет дорожек, и audit_mix.py
не может сравнить речь с музыкой. Скрипт пересобирает каждую дорожку из исходников по таймлайну
проекта с громкостью клипа (LoudnessGain × VolumeGain) и затуханиями (FadeInTime/FadeOutTime),
как их выставили в Filmora. Проект только читается.

Запуск: python3 wfp_stems.py <project.wfp> <папка> [--rate 48000] [--mix] [--deliver -14]
Пишет в <папка>: музыка.wav, голос.wav, без_музыки.wav (живой звук + шумы, как _без_музыки у render_plan),
шумы.wav, segments.json (видео главной дорожки: start, end, src, in, out — для audit_mix/audit_frames)
и stems.md (что куда попало, клипы с ключами громкости — их скрипт не учитывает и перечисляет; пик суммы дорожек).
--mix — ещё сведение.wav: стерео-сумма всех клипов, float32 без ограничения пика, — звук экспорта Filmora до
её экспорта (сверено с экспортом v23e серии 1: интеграл и пик). Им audit_mix проверяет проект как фильм: разборчивость
(whisper) и тишину по новому сведению, а не по старому экспорту; пик сведения — «красный сектор» индикатора Filmora.
--deliver LUFS — уровень выдачи для audit_mix: проект после wfp_level.py звучит около −23 LUFS, а пороги audit_mix абсолютные
(на −14), поэтому все файлы умножаются на (LUFS − интеграл сведения) дБ и пишутся float; пики в stems.md — до умножения.
Выключенная дорожка Filmora (mute) в экспорт не идёт — её клипы пропускаются и перечисляются в stems.md.

Моно-дорожки — 0,707·(L+R) стерео-модели (как ffmpeg сводит экспорт в моно), стерео-модель — моно-исходник на оба канала.
Сортировка по папке файла: «музыка» или имя ES_… → музыка (и любой аудиофайл на дорожке, где большинство — музыка); «звуки» → шумы; видеофайл → живой звук;
прочий .wav/.mp3/.m4a → голос за кадром. Моно 48 кГц, float без ограничения пика.
"""
import argparse
import json
import os
import subprocess
import sys
import wave
from urllib.parse import unquote

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from filmora_edl import U, clip_row, load_timeline  # noqa: E402

VIDEO_EXT = {".mp4", ".mov", ".m4v", ".mts", ".avi"}


def effect_params(clip, eid):
    for ch in clip.get("effectChainList", []):
        for e in ch.get("effectList", []):
            if e.get("id") == eid:
                return {p["name"]: p["fxParam"].get("unValue") for p in e.get("paramList", [])}
    return {}


def gain_of(clip):
    v = effect_params(clip, "audio/effect/volume")
    g = 1.0
    if v.get("LoudnessGainEnable") and v.get("LoudnessGain") is not None:
        g *= float(v["LoudnessGain"])
    g *= 10 ** (float(v.get("VolumeGain", 0.0) or 0.0) / 20)
    f =effect_params(clip, "audio/effect/fade")
    return g, float(f.get("FadeInTime", 0) or 0), float(f.get("FadeOutTime", 0) or 0)


def has_keyframes(clip):
    p = (clip.get("volumeKeyframe") or {}).get("parameter") or ""
    return bool(p) and '"keyframeSets": []' not in p


def kind_of(path):
    low = path.lower()
    ext = os.path.splitext(low)[1]
    if "/звуки/" in low:  # шумы лежат и внутри папки музыки («6 музыка/звуки»)
        return "шумы"
    if "музык" in low or os.path.basename(low).startswith("es_"):  # Epidemic Sound и из «Загрузок»
        return "музыка"
    if ext in VIDEO_EXT:
        return "живой"
    return "голос"


MONO_PAN_DB = 0.0   # моно-исходник (звук Pocket 3) в миксе Filmora — на оба канала без поправки: сведение.wav сходится
                    # с экспортом v23e серии 1 (07.12) с медианой +0,07 LU по 3-секундной громкости, интеграл −14,0 / −14,4.
DOWNMIX = 0.7071    # моно-дорожка = 0,707·(L+R), как -ac 1 у ffmpeg для стерео (им же audit_mix сводит экспорт). Стерео-исходники —
                    # как раньше; моно-исходник выходит на +3 дБ громче прежних дорожек (тогда -ac 1 оставлял его как есть,
                    # а экспорт, сведённый тем же ffmpeg, даёт 1,41·x): речь Pocket против стерео-музыки была занижена на 3 дБ.
_CH = {}


def channels(path):
    """Каналов в первом звуковом потоке (его берут ffmpeg и Filmora: streamId клипа = индекс этого потока)."""
    if path not in _CH:
        r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a:0", "-show_entries", "stream=channels",
                            "-of", "csv=p=0", path], capture_output=True, text=True)
        _CH[path] = int((r.stdout.strip().splitlines() or ["2"])[0] or 2)
    return _CH[path]


def decode(path, a, dur, speed, rate, stereo=False):
    """Звук клипа: моно, как -ac 1 у ffmpeg; stereo — массив (n, 2), моно-исходник — на оба канала (MONO_PAN_DB)."""
    flt = f"atempo={speed:.4f}" if abs(speed - 1) > 0.01 and 0.5 <= speed <= 2 else "anull"
    mono_src = stereo and channels(path) == 1
    cmd = ["ffmpeg", "-v", "error", "-nostdin", "-ss", f"{a:.3f}", "-t", f"{dur * speed:.3f}", "-i", path,
           "-vn", "-ac", "2" if stereo and not mono_src else "1", "-ar", str(rate), "-af", flt, "-f", "f32le", "-"]
    r = subprocess.run(cmd, capture_output=True)
    x = np.frombuffer(r.stdout, dtype=np.float32)
    if not stereo:
        return x
    if mono_src:
        return np.repeat(x[:, None], 2, axis=1) * np.float32(10 ** (MONO_PAN_DB / 20))
    return x.reshape(-1, 2)


def write_float_wav(path, x, rate):
    """WAV float32 (моно или (n, 2)) — пики выше 0 dBFS сохраняются, как в микшере Filmora до экспорта."""
    x = np.ascontiguousarray(x, dtype="<f4")
    ch = 1 if x.ndim == 1 else x.shape[1]
    import struct
    with open(path, "wb") as f:
        n = x.size * 4
        f.write(b"RIFF" + struct.pack("<I", 36 + n) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 3, ch, rate, rate * 4 * ch, 4 * ch, 32)
                + b"data" + struct.pack("<I", n))
        f.write(x.tobytes())


def peak_db(x):
    p = float(np.max(np.abs(x))) if x.size else 0.0
    return 20 * np.log10(p) if p > 0 else -120.0


def write_wav(path, x, rate):
    y = np.clip(x, -1, 1)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes((y * 32767).astype("<i2").tobytes())


def integrated_lufs(x, rate):
    """Интеграл BS.1770 (стерео, со стробированием) — ffmpeg ebur128 по массиву (n, 2) без записи файла."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-f", "f32le", "-ar", str(rate), "-ac", "2", "-i", "-",
                        "-af", "ebur128", "-f", "null", "-"], input=np.ascontiguousarray(x, dtype="<f4").tobytes(),
                       capture_output=True)
    txt = r.stderr.decode("utf-8", "replace")
    tail = txt[txt.rfind("Summary:"):] if "Summary:" in txt else txt
    for ln in tail.splitlines():
        if ln.strip().startswith("I:"):
            return float(ln.split()[1])
    raise SystemExit("ebur128: нет интеграла сведения")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("out")
    ap.add_argument("--rate", type=int, default=48000)
    ap.add_argument("--mix", action="store_true", help="ещё сведение.wav — стерео-сумма float32")
    ap.add_argument("--deliver", type=float, metavar="LUFS",
                    help="уровень выдачи: все файлы умножены так, чтобы сведение было LUFS (-14 для audit_mix); включает --mix")
    args = ap.parse_args()
    if args.deliver is not None:
        args.mix = True
    os.makedirs(args.out, exist_ok=True)
    d = load_timeline(args.project)
    cur = d.get("currentTimelineId")
    tls = d["timelineInfos"]
    tl = next((t for t in tls if t.get("timelineId") == cur), tls[0])

    audio, video_main, notes = [], None, []
    for i, tr in enumerate(tl["trackInfos"]):
        cl = tr.get("clipList", [])
        if tr.get("trackType") == 2:
            if tr.get("mute"):   # дорожка выключена в Filmora (значок динамика): её клипы в экспорт не идут (s2 v23, 14.12)
                notes.append(f"дорожка {i} выключена в проекте: клипов {len(cl)} не звучат — пропущены")
                continue
            for c in cl:
                audio.append((i, c))
        elif tr.get("trackType") == 1 and cl and video_main is None:
            video_main = cl  # нижняя видеодорожка — основной ряд

    votes = {}
    for i, c in audio:
        p = clip_row(c, 0.0)["path"]
        if p:
            votes.setdefault(i, []).append(kind_of(p))
    track_kind = {i: max(set(v), key=v.count) for i, v in votes.items()}

    end = max((c.get("tlEnd", 0) / U for _, c in audio), default=0)
    if video_main:
        end = max(end, max(c.get("tlEnd", 0) / U for c in video_main))
    n = int(end * args.rate) + args.rate
    stems = {k: np.zeros(n, dtype=np.float32) for k in ("музыка", "голос", "живой", "шумы")}
    counts = {k: 0 for k in stems}
    mix = np.zeros((n, 2), dtype=np.float32) if args.mix else None
    for i, c in audio:
        r = clip_row(c, 0.0)
        if not r["path"] or not os.path.exists(r["path"]) or r["dur"] <= 0:
            notes.append(f"нет файла: дорожка {i}, {r['src']} {r['tl_in']:.1f} с")
            continue
        k = kind_of(r["path"])
        if k == "голос" and track_kind.get(i) == "музыка":
            k = "музыка"  # трек, добавленный на музыкальную дорожку из другой папки
        g, fi, fo = gain_of(c)
        if effect_params(c, "audio/effect/clip_volume"):
            notes.append(f"clip_volume не учтён: дорожка {i}, {r['src']} {r['tl_in']:.1f} с")
        if has_keyframes(c):
            notes.append(f"ключи громкости не учтены: дорожка {i}, {r['src']} {r['tl_in']:.1f}–{r['tl_out']:.1f} с")
        xs = decode(r["path"], r["src_in"], r["dur"], r["speed"], args.rate, stereo=True)
        x = (xs[:, 0] + xs[:, 1]) * np.float32(DOWNMIX) if len(xs) else np.zeros(0, dtype=np.float32)
        vgf = 10 ** (float(effect_params(c, "audio/effect/volume").get("VolumeGain", 0.0) or 0.0) / 20)
        if len(xs) and float(np.max(np.abs(xs))) * vgf > 1.0:
            # внутри клипа Filmora: VolumeGain → упор в 0 dBFS → LoudnessGain. Сверка v23e: музыка с VolumeGain +7…+10 дБ
            # (LoudnessGain 0,24–0,33) в экспорте тише модели на 1–7,7 дБ; живой звук с LoudnessGain до ×15 при VolumeGain 0 —
            # как в модели. Дорожка здесь громче экспорта; wfp_level.py держит пик клипа после VolumeGain ≤ −7 dBFS
            notes.append(f"VolumeGain упирает клип в 0 dBFS ({20 * np.log10(float(np.max(np.abs(xs))) * vgf):+.1f}): дорожка {i}, "
                         f"{r['src']} {r['tl_in']:.1f} с — Filmora его ограничит, дорожка громче экспорта")
        m = min(len(x), int(r["dur"] * args.rate))
        if m <= 0:
            continue
        x = x[:m] * g
        env = np.ones(m, dtype=np.float32)
        if fi > 0:
            k_in = min(m, int(fi * args.rate))
            env[:k_in] = np.linspace(0, 1, k_in, dtype=np.float32)
        if fo > 0:
            k_out = min(m, int(fo * args.rate))
            env[m - k_out:] *= np.linspace(1, 0, k_out, dtype=np.float32)
        a = int(r["tl_in"] * args.rate)
        stems[k][a:a + m] += x * env
        if mix is not None:
            mix[a:a + m] += xs[:m] * (g * env)[:, None]
        counts[k] += 1

    total = stems["музыка"] + stems["голос"] + stems["живой"] + stems["шумы"]
    pk = [f"Пик суммы дорожек (моно): {peak_db(total):.1f} dBFS; " + ", ".join(f"{k} {peak_db(v):.1f}" for k, v in stems.items())]
    if mix is not None:
        pk.append(f"Пик сведения (стерео, по каналам): {peak_db(mix):.1f} dBFS — сведение.wav")
    del total
    write = write_wav
    if args.deliver is not None:
        # уровень выдачи: пороги audit_mix (ПРОВАЛ, окна речи −45 дБ, «музыка есть» −75 дБ) — абсолютные, на фильм −14 LUFS
        # (запасы ЗАПАС, МУЗЫКА ПОД ГОЛОСОМ, МУЗЫКА НЕ СЛЫШНА — относительные, с 15.12), а проект после
        # wfp_level звучит около −23; наш проход после экспорта Filmora поднимет всё одним усилением (pipeline.md, шаг volume).
        # Пики выше — уровень проекта (красный сектор Filmora); файлы — float, чтобы подъём не срезал пики
        i_mix = integrated_lufs(mix, args.rate)
        gdb = args.deliver - i_mix
        f = np.float32(10 ** (gdb / 20))
        for k in stems:
            stems[k] *= f
        mix *= f
        write = write_float_wav
        pk.append(f"Уровень выдачи: интеграл сведения {i_mix:.1f} LUFS → {args.deliver:.1f}, все файлы умножены на {gdb:+.1f} дБ "
                  f"(пики выше — до умножения)")
    write(os.path.join(args.out, "музыка.wav"), stems["музыка"], args.rate)
    write(os.path.join(args.out, "голос.wav"), stems["голос"], args.rate)
    write(os.path.join(args.out, "шумы.wav"), stems["шумы"], args.rate)
    write(os.path.join(args.out, "без_музыки.wav"), stems["живой"] + stems["шумы"], args.rate)
    if mix is not None:
        write_float_wav(os.path.join(args.out, "сведение.wav"), mix, args.rate)

    segs = []
    for c in sorted(video_main or [], key=lambda c: c.get("tlBegin", 0)):
        r = clip_row(c, 0.0)
        segs.append({"start": round(r["tl_in"], 3), "end": round(r["tl_out"], 3), "src": r["path"],
                     "in": round(r["src_in"], 3), "out": round(r["src_out"], 3), "note": r["src"]})
    with open(os.path.join(args.out, "segments.json"), "w", encoding="utf-8") as f:
        json.dump(segs, f, ensure_ascii=False, indent=1)

    lines = [f"# Дорожки из {os.path.basename(args.project)}", "",
             f"Длина {end / 60:.1f} мин; клипов: " + ", ".join(f"{k} {v}" for k, v in counts.items()),
             f"Отрезков основного видеоряда: {len(segs)}"] + pk + [""] + [f"- {x}" for x in notes]
    with open(os.path.join(args.out, "stems.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))

if __name__ == "__main__":
    main()
