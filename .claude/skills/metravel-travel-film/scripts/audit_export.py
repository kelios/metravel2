#!/usr/bin/env python3
"""Сверка экспорта Filmora с проектом: не пропал ли в экспорте звук клипа (речь, живой звук, голос за кадром).

Зачем (s2 GR21, 15.12): Filmora выбросила из экспорта v23a звук двух файлов целиком — вертикальной копии
8bda2cb7c8.mp4 (15:13–15:25) и DJI_…0155_D.MP4 (21:43–22:46). Сергей в кадре говорит, а в фильме звучит одна
музыка. Проект при этом верный: клипы на включённой дорожке, громкость обычная (+10 и −0,6 дБ), запись медиатеки
и сведения о звуке файла те же, что у звучащих файлов. audit_mix и wfp_stems этого не видят: они строят звук
из проекта, а не слушают экспорт. Эта проверка слушает сам экспорт.

Как: дорожки проекта (`wfp_stems.py <проект> <папка> --deliver -14`) задают, сколько энергии каждый клип должен
дать в своём отрезке. Экспорт приводится к масштабу дорожек по медиане громких окон (подходит и сырой экспорт
Filmora около −23 LUFS, и файл для YouTube на −14). По каждому клипу речи и живого звука не короче MIN_DUR:
доля = (энергия экспорта − энергия остальных дорожек) / энергия клипа. Клип, который в своём отрезке громче
остального на DOMINATE дБ, а доля ниже LOST, — «ЗВУК ПРОПАЛ В ЭКСПОРТЕ». Файл, у которого пропали все клипы, —
отдельной строкой: это поломка Filmora на файле, а не громкость клипа.

Запуск: python3 audit_export.py <экспорт.mp4|wav> <проект.wfp> <папка дорожек> [--out отчёт.md]
Код выхода 1 — есть пропавший звук (блокер выдачи), 0 — нет.

Лечение: в Filmora заменить файл в медиатеке (ПКМ → «Заменить медиа» тем же файлом) или удалить и вставить клипы
заново и экспортировать снова; если экспорт уже залит — звук пропавших клипов собирается из исходников с
громкостью проекта и вклеивается в звук выдачи только в этих отрезках (pipeline.md, «Пропал звук в экспорте»).
"""
import argparse
import math
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from filmora_edl import clip_row, load_timeline  # noqa: E402
from wfp_stems import kind_of  # noqa: E402

RATE = 8000          # частота сверки: энергия по окнам, спектр не нужен
WIN = 0.5            # окно приведения масштаба, с
MIN_DUR = 0.5        # клипы короче не проверяются: ступени приглушения по 0,07–0,13 с
FLOOR = -45.0        # клип тише этого (на уровне выдачи −14) не проверяется
DOMINATE = 3.0       # клип должен быть громче остальных дорожек в своём отрезке на столько дБ
LOST = 0.2           # дошло меньше 20 % энергии клипа — пропал (норма — 0,8–1,2)


def load(path):
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "1", "-ar", str(RATE),
                        "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).astype(np.float64)


def tc(t):
    return f"{int(t // 60)}:{t % 60:05.2f}"


def db(x):
    return 10 * math.log10(max(x, 1e-12))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("export")
    ap.add_argument("project")
    ap.add_argument("stems", help="папка wfp_stems.py --deliver -14: музыка.wav, голос.wav, без_музыки.wav")
    ap.add_argument("--out")
    a = ap.parse_args()

    E = load(a.export)
    S = {k: load(os.path.join(a.stems, f"{k}.wav")) for k in ("музыка", "голос", "без_музыки")}
    n = min(len(E), *(len(v) for v in S.values()))
    E = E[:n]
    S = {k: v[:n] for k, v in S.items()}

    # масштаб экспорта к дорожкам: медиана отношения энергий в громких окнах
    w = int(WIN * RATE)
    m = n // w
    def wins(x):
        return (x[:m * w].reshape(m, w) ** 2).mean(1)
    eE, eM = wins(E), sum(wins(v) for v in S.values())
    loud = eM > np.percentile(eM, 50)
    scale = float(np.median(eE[loud] / np.maximum(eM[loud], 1e-12)))
    E = E / math.sqrt(scale)

    d = load_timeline(a.project)
    tl = next((t for t in d["timelineInfos"] if t.get("timelineId") == d.get("currentTimelineId")), d["timelineInfos"][0])
    rows, per_file = [], {}
    for i, tr in enumerate(tl["trackInfos"]):
        if tr.get("trackType") != 2 or tr.get("mute"):
            continue
        for c in tr.get("clipList", []):
            r = clip_row(c, 0.0)
            if not r["path"] or r["dur"] < MIN_DUR:
                continue
            k = kind_of(r["path"])
            if k in ("музыка", "шумы"):
                continue
            own = "голос" if k == "голос" else "без_музыки"
            s, e = int(r["tl_in"] * RATE), min(int(r["tl_out"] * RATE), n)
            if e - s < RATE * MIN_DUR:
                continue
            e_own = float((S[own][s:e] ** 2).mean())
            e_rest = float(sum((S[x][s:e] ** 2).mean() for x in S if x != own))
            if db(e_own) < FLOOR or db(e_own) < db(e_rest) + DOMINATE:
                continue
            e_exp = float((E[s:e] ** 2).mean())
            frac = (e_exp - e_rest) / e_own
            f = per_file.setdefault(r["src"], [0, 0])
            f[0] += 1
            if frac < LOST:
                f[1] += 1
                rows.append((r["tl_in"], r["tl_out"], i, r["src"], db(e_own), db(e_rest), db(e_exp), frac))

    out = [f"# Сверка экспорта с проектом: {os.path.basename(a.export)}", "",
           f"Проект: {os.path.basename(a.project)}; масштаб экспорта к дорожкам {10 * math.log10(scale):+.1f} дБ; "
           f"проверено клипов: {sum(v[0] for v in per_file.values())} из {len(per_file)} файлов.", ""]
    whole = [(src, v[0]) for src, v in per_file.items() if v[0] and v[1] == v[0]]
    if rows:
        out += [f"## ЗВУК ПРОПАЛ В ЭКСПОРТЕ — {len(rows)} клипов", ""]
        if whole:
            out += ["Файлы, у которых пропали все клипы (поломка Filmora на файле — заменить медиа и экспортировать заново):", ""]
            out += [f"- {src} — клипов {k}" for src, k in whole] + [""]
        out += ["| время | дорожка | файл | клип, дБ | остальное, дБ | в экспорте, дБ | дошло |", "| --- | --- | --- | --- | --- | --- | --- |"]
        out += [f"| {tc(t0)}–{tc(t1)} | {i} | {src} | {eo:.1f} | {er:.1f} | {ex:.1f} | {fr:.0%} |"
                for t0, t1, i, src, eo, er, ex, fr in rows]
    else:
        out += ["Пропавшего звука нет: каждый клип речи и живого звука дошёл до экспорта."]
    text = "\n".join(out) + "\n"
    if a.out:
        open(a.out, "w").write(text)
    print(text)
    sys.exit(1 if rows else 0)


if __name__ == "__main__":
    main()
