#!/usr/bin/env python3
"""Возврат звука, который Filmora выбросила из экспорта (audit_export.py: «ЗВУК ПРОПАЛ В ЭКСПОРТЕ»), без нового экспорта.

Берёт звук экспорта, добавляет к нему клипы названных файлов — из исходников, с громкостью, затуханиями и скоростью
проекта (как wfp_stems.py) — и пишет WAV (float32, 48 кГц, стерео) на уровне экспорта. Картинка не трогается: дальше
обычный мастеринг к −14 LUFS берёт видео из экспорта, а звук — из этого WAV (pipeline.md, «Пропал звук в экспорте»).

Запуск: python3 restore_lost_audio.py <экспорт.mp4> <проект.wfp> <дорожки/сведение.wav> <звук.wav> --file ИМЯ [--file ИМЯ …]
сведение.wav — из `wfp_stems.py --deliver`: по нему меряется сдвиг и масштаб экспорта, и после вклейки сверяется весь
фильм по окнам 0,5 с. Экспорт должен быть сырой (до мастеринга). Файл, чей звук дошёл хотя бы частично, прибавлять
нельзя — удвоится: называй только файлы, у которых по сверке пропали все клипы.
Код выхода 1 — сдвиг больше 2 мс, либо после вклейки экспорт 2 с подряд тише проекта на LOW дБ и больше.
"""
import argparse
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from filmora_edl import clip_row, load_timeline  # noqa: E402
from wfp_stems import decode, gain_of, write_float_wav  # noqa: E402

RATE = 48000
LOW = 4.0        # окно тише проекта на столько дБ — в экспорте не хватает звука
RUN = 4          # столько окон подряд (2 с) — пропажа; одиночные окна — кривые затуханий Filmora, у нас они линейные
FLOOR = -45.0    # окна проекта тише этого (уровень дорожек, −14) не сверяются


def pcm(path):
    r = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", path, "-vn", "-ac", "2", "-ar", str(RATE),
                        "-f", "f32le", "-"], capture_output=True, check=True)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).copy()


def lag(a, b, span=2400):
    """Сдвиг a относительно b в сэмплах (взаимная корреляция, ±span)."""
    n = len(a)
    f = np.fft.rfft(a, 2 * n) * np.conj(np.fft.rfft(b, 2 * n))
    c = np.fft.irfft(f)
    c = np.concatenate([c[-span:], c[:span + 1]])
    return int(np.argmax(c)) - span


def tc(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("export")
    ap.add_argument("project")
    ap.add_argument("mix")
    ap.add_argument("out")
    ap.add_argument("--file", action="append", required=True, help="имя исходника, чей звук пропал целиком")
    a = ap.parse_args()

    x, mix = pcm(a.export), pcm(a.mix)
    n = min(len(x), len(mix))
    mono, ref = x[:n].mean(1), mix[:n].mean(1)
    w = RATE // 2
    m = n // w

    def en(v):
        return 10 * np.log10(np.maximum((v[:m * w].reshape(m, w).astype(np.float64) ** 2).mean(1), 1e-12))
    ref_db = en(ref)
    loud = ref_db > np.percentile(ref_db, 50)
    scale = float(np.median((en(mono) - ref_db)[loud]))      # экспорт относительно дорожек, дБ

    lags = []
    for t in np.linspace(0.05, 0.95, 9) * n:
        s = int(t)
        lags.append(lag(mono[s:s + 10 * RATE], ref[s:s + 10 * RATE]))
    shift = int(np.median(lags))
    print(f"масштаб экспорта к дорожкам {scale:+.2f} дБ; сдвиг {shift} сэмплов ({shift / RATE * 1000:+.2f} мс), замеры {lags}")
    bad = abs(shift) > RATE * 0.002

    d = load_timeline(a.project)
    tl = next((t for t in d["timelineInfos"] if t.get("timelineId") == d.get("currentTimelineId")), d["timelineInfos"][0])
    found = {f: 0 for f in a.file}
    # громкость клипа проекта -> уровень экспорта: сведение умножено на deliver, экспорт относительно него — scale;
    # проект и экспорт совпадают по уровню (сверка s1 v23e), поэтому клип прибавляется с громкостью проекта как есть
    for i, tr in enumerate(tl["trackInfos"]):
        if tr.get("trackType") != 2 or tr.get("mute"):
            continue
        rs = [clip_row(c, 0.0) for c in tr.get("clipList", [])]
        for c, r in zip(tr.get("clipList", []), rs):
            if r["src"] not in found or not r["path"] or r["dur"] <= 0:
                continue
            # ступень громкости: соседний клип того же файла продолжает звук встык — там края не гасим
            near = [q for q in rs if q["src"] == r["src"] and q is not r]
            cont_in = any(abs(q["tl_out"] - r["tl_in"]) < 0.002 and abs(q["src_out"] - r["src_in"]) < 0.01 for q in near)
            cont_out = any(abs(q["tl_in"] - r["tl_out"]) < 0.002 and abs(q["src_in"] - r["src_out"]) < 0.01 for q in near)
            g, fi, fo = gain_of(c)
            y = decode(r["path"], r["src_in"], r["dur"], r["speed"], RATE, stereo=True)
            s = round(r["tl_in"] * RATE) + shift
            k = min(len(y), round(r["tl_out"] * RATE) + shift - s, len(x) - s)
            if k <= 0:
                continue
            env = np.ones(k, dtype=np.float32)
            # край без затухания — 5 мс, чтобы вклейка не щёлкнула
            ki = min(k, max(int(fi * RATE), 0 if cont_in else 240))
            ko = min(k, max(int(fo * RATE), 0 if cont_out else 240))
            if ki:
                env[:ki] = np.linspace(0, 1, ki, dtype=np.float32)
            if ko:
                env[k - ko:] *= np.linspace(1, 0, ko, dtype=np.float32)
            x[s:s + k] += y[:k] * (np.float32(g) * env)[:, None]
            found[r["src"]] += 1
            print(f"+ края {fi:.2f}/{fo:.2f} {tc(r['tl_in'])}–{tc(r['tl_out'])} дорожка {i} {r['src']} {20 * np.log10(max(g, 1e-6)):+.1f} дБ")
    for f, k in found.items():
        if not k:
            raise SystemExit(f"в проекте нет звучащих клипов файла: {f}")

    diff = en(x[:n].mean(1)) - scale - ref_db
    low = [i for i in range(m) if ref_db[i] > FLOOR and diff[i] < -LOW]
    high = [i for i in range(m) if ref_db[i] > FLOOR and diff[i] > LOW]
    print(f"сверка с проектом: окон {int((ref_db > FLOOR).sum())}, тише проекта на {LOW:.0f}+ дБ — {len(low)}, громче — {len(high)}")
    for name, ids in (("тише", low), ("громче", high)):
        for i in ids[:40]:
            print(f"  {name} {tc(i * 0.5)}: проект {ref_db[i]:.1f}, экспорт {ref_db[i] + diff[i]:.1f} дБ")
    write_float_wav(a.out, x, RATE)
    runs = [i for i in low if all(i + j in low for j in range(RUN))]
    if runs:
        print("НЕ ХВАТАЕТ ЗВУКА: " + ", ".join(tc(i * 0.5) for i in runs))
    sys.exit(1 if bad or runs else 0)


if __name__ == "__main__":
    main()
