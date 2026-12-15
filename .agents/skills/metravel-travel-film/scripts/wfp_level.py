#!/usr/bin/env python3
"""Автоуровень звука проекта Filmora (.wfp): правки громкости для wfp_patch.py по правилам auto_level.py.

uv run --with numpy --with scipy python wfp_level.py <проект.wfp> <правки.json> [--words-root DIR] [--alias A.json …]
    [--maps DIR] [--cache DIR] [--target T] [--report отчёт.md]

Нужен, когда серию домонтировала владелица в Filmora: render_plan.py и его автоуровни (auto_level.py) к проекту не
применить, а ручные пачки gain/duck по находкам audit_mix (v23e серии 1: ~20 правок) не сходятся — речь по сценам от −18
до −27 LUFS, музыка на видах громче речи, «почти весь звук в красном секторе» индикатора Filmora (владелец 07.12).
Скрипт меряет каждый звуковой клип таймлайна (исходник без громкости клипа, стерео, как его кладёт Filmora) и пишет
АБСОЛЮТНУЮ громкость каждого клипа: прежние gain/duck проекта — только текущее состояние, к ним ничего не прибавляется.
Проект только читается; правки применяет wfp_patch.py в новую версию.

Правила (константы и функции — из auto_level.py: real_words, is_talk, merge, view_music, UNDER, VIEW_BELOW, GAP, VO_*,
ATTACK, RELEASE, MAX_LIFT, MAX_CUT):
  речь живых клипов   клип с разговором (слов расшифровки ≥ TALK_MIN_WORDS) — к цели речи T по окнам слов (мощность
                      стерео, K-взвешенная, как LUFS; окна не тише максимума на 20 дБ). Подъём против нынешнего — не больше
                      MAX_LIFT: шум ветра не тащим, такие клипы — в списке «не дотянуто».
  голос за кадром     к той же T по окнам голоса.
  живой звук без слов (ветер, прибой) — не громче T − AMB_BELOW; только вниз.
  шумы                не громче T − 3; только вниз.
  музыка              на видах — к уровню речи фильма: view_music(речь − VIEW_BELOW, живой звук рядом), речь — медиана
                      громкости разговорных клипов целиком (как её меряет ГРОМКО у audit_mix, с паузами); под речью — на UNDER
                      ниже речи и по K-громкости, и по сырой мощности (ЗАПАС у audit_mix — по сырой); под голосом за кадром —
                      на VO_UNDER ниже голоса (владелец 15.12: ~12 дБ, вместо потолка −32 дБ), голос — по окнам, где он
                      звучит; уровень такого приглушения — по энергии области (в среднем VO_UNDER; каждый отрезок
                      видеоряда и первые 0,5 с фразы не ближе MIX_MIN, как режет audit_mix), под живой речью — по самому
                      строгому окну. Приглушение — duck по окнам разговора: паузы короче
                      GAP (голос — VO_GAP) не поднимают музыку, подхват за ATTACK до первого слова (голос — VO_PRE), отпуск
                      через RELEASE (VO_EDGE) после последнего; просвет короче MERGE_GAP — тоже под приглушением; тихий
                      кусок трека на виде подтягивается, громкий — опускается (≥ VIEW_RUN).
                      Громкость трека — по 3-секундной K-громкости клипа без затуханий; два трека разом — каждый на 10·lg n ниже.
  пик                 пик каждого клипа после громкости (99-й процентиль окон 0,1 с: одиночный щелчок не решает за всю фразу)
                      — не выше PEAK_CLIP, самый громкий сэмпл — не выше SAT_TOP. Внутри клипа Filmora считает VolumeGain → упор в 0 dBFS → LoudnessGain (сверка
                      v23e: музыка с VolumeGain +7…+10 при LoudnessGain 0,25 в экспорте на 1–7,7 дБ тише расчёта), поэтому
                      громкость пишется одним VolumeGain при выключенной нормализации (wfp_patch gain total_db), без упора.
  громкие места речи  живой разговор, который из-за пика встал бы ниже T больше чем на PT_MIN, встаёт на T, а места с пиком
                      выше PEAK_CLIP (речь у самого микрофона, смех, удар) приглушаются duck с рампой PT_RAMP: соседние
                      места с похожим перебором — одной зоной (PT_ZONE), иначе фон «качается»; место со словами — только до
                      PT_WORD_TOP и не глубже PT_WORD_CUT (иначе пропадает слово), остаток — весь клип ниже. Клип, громкий больше чем на
                      PT_SHARE, остаётся в «не дотянуто». Duck режет клип на куски — связка звука с видео в Filmora рвётся, как
                      после «Отсоединить звук» (s2 v23a: DJI_0155 21:43 и 22:10, вертикаль 15:13 — без этого на 8–10 дБ тише).
Выключенная дорожка Filmora (mute) не звучит: её клипы не меряются и не правятся (в отчёте — «Заметки»).

Цель T (LUFS речи в стерео-миксе) — чтобы в Filmora не было красного: пик клипа не выше −7 dBFS (сумма — около −6),
до −14 LUFS / −1 dBTP экспорт доводит наш аудио-проход после Filmora (pipeline.md, «звук экспорта Filmora»: volume на
−14 − I, aac_at, лимитер с передискретизацией) — без пересжатия картинки. Желаемый интеграл экспорта −18…−20 LUFS
строгий пик не даёт: s1 v23f — T −22, интеграл проекта −23,4, проход после Filmora поднимает на +9,4 дБ. Речь с пиком −6 dBFS при пик-факторе живой
речи 14–18 дБ звучит около −20…−22 LUFS. По умолчанию T = 20-й процентиль достижимой громкости разговорных клипов
(T − L ≤ PEAK_CLIP − пик), но в пределах T_RANGE: так 4 клипа из 5 встают ровно на T, остальные ниже на 1–3 дБ, и ни
один не уходит в красное. --target задаёт T вручную.

--words-root  расшифровки исходников (*.words.json), как у audit_mix; --alias копия → [исходник, сдвиг] (можно несколько);
--maps DIR    карты копий в папке (unused.load_maps: размытие, номера, память, вертикали) — слова для копий;
--cache DIR   замеры клипов (по файлу, окну и скорости) — повторный прогон после правки правил идёт за секунды;
--report      таблица клипов: было → стало, «не дотянуто» (слова тонут в ветре или пик не даёт поднять), приглушения.
В правках у каждой записи — «почему». Порядок: gain total_db клипа, затем его duck от позднего к раннему (каждый
следующий режет первый кусок, начинающийся там же).
"""
import argparse
import hashlib
import json
import math
import os
import re
import sys
import unicodedata

import numpy as np
from scipy.signal import lfilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import auto_level as AL                                   # noqa: E402
from auto_level import (ATTACK, GAP, MAX_CUT, MAX_LIFT, RELEASE, UNDER, VIEW_BELOW, VO_EDGE, VO_GAP, VO_MARGIN,  # noqa: E402
                        MIX_MIN, VO_PRE, VO_UNDER, is_talk, merge, real_words, view_music)
from filmora_edl import U, clip_row, load_timeline        # noqa: E402
from wfp_stems import decode, effect_params, has_keyframes, kind_of  # noqa: E402

RATE = 48000
WIN = AL.WIN                 # 0,1 с — шаг окон, как у auto_level
PEAK_CLIP = -7.0             # пик клипа после громкости, dBFS (сводка ≤ −6: под речью музыка на 13 дБ тише и почти не прибавляет)
SAT_TOP = -1.0               # самый громкий сэмпл клипа после громкости, dBFS: VolumeGain выше упирает клип в 0 dBFS — Filmora режет
                             # (s1 v23f: DJI_0127 +0.9, DJI_0073 +2.5 сверх 0 dBFS; p99 одиночный щелчок пропускает)
T_RANGE = (-22.0, -19.0)     # цель речи, LUFS стерео: −19 — пики речи уже у −6; −22 — разговор начинает тонуть в шуме кадра
AMB_BELOW = 6.0              # живой звук без слов — не громче T − 6
SFX_BELOW = 3.0              # шумы — не громче T − 3
RAMP = 0.6                   # спуск и подъём приглушения, с (wfp_patch: 5 ступеней снаружи [from, to])
MERGE_GAP = 2 * RAMP + 0.3   # просвет между приглушениями короче этого — музыка не успеет подняться, приглушение сплошное.
                             # Шире нельзя: просвет 2–3,7 с под приглушением на видах без живого звука — ПРОВАЛ (s1 v23f, 42:34)
LIFT_MIN, DIP_MIN = 4.0, 3.0 # место вида, где нужная громкость трека выше базы на 4 дБ (тихий кусок трека) или ниже на 3 —
VIEW_RUN = 2.0               # отдельный участок, если держится ≥ 2 с (auto_level: «тихие вступления подтягиваются»)
MUTED = -40.0                # клип тише этого — заглушён в проекте, не трогаем
PT_MIN = 2.0                 # речь клипа не дотягивает до T из-за пика больше чем на столько дБ — громкие места приглушаются
PT_PAD, PT_MINLEN = 0.1, 0.6 # приглушение громкого места: запас вокруг окон с пиком и наименьшая длина (wfp_patch duck — ≥ 0,5 с после кадров)
PT_RAMP = 0.4                # спуск и подъём приглушения громкого места, с: 5 ступеней по 2–3 кадра (0,2 с выродилась в одну ступень 7 дБ)
PT_WORD_TOP, PT_WORD_CUT = -2.0, 6.0  # место со словами: пик до −2 dBFS (вспышка, без упора в 0) и приглушение не глубже 6 дБ
PT_SHARE = 0.35              # громкие места занимают больше этой доли клипа — громкий весь клип, приглушать нечего
PT_ZONE, PT_ZONE_DB = 2.0, 3.0  # места ближе 2 с с перебором ±3 дБ — одна зона (речь у самого микрофона): иначе фон «качается»
PT_SKIP = 1.0                # перебор меньше 1 дБ не приглушаем (пик −6…−7 dBFS, до упора SAT_TOP далеко)
SEG_UNDER = 12.0             # музыка под разговором ниже средней громкости отрезка (с паузами) — ТОНЕТ у audit_mix требует ≥ 10
VO_FLOOR = 35.0              # окна голоса за кадром — не тише пика клипа на столько дБ (файл голоса чистый, паузы — тишина)
DELIVER, I_BELOW_T = -14.0, 1.5   # громкость выдачи и интеграл проекта ниже T: абсолютные пороги auto_level/audit_mix
                             # (VIEW_FLOOR, ПРОВАЛ) рассчитаны на фильм −14 LUFS; проект тише на LIFT = DELIVER − (T − I_BELOW_T),
                             # его добавит проход после Filmora — потолки переводятся в уровень проекта
VIEW_MARGIN = 1.5            # музыка вида не выше речи рядом (как ГРОМКО: медиана отрезков-разговоров ±60 с) + VIEW_MARGIN − VIEW_BELOW
K_OFF = -0.691               # LUFS = −0,691 + 10·lg(мощность K)
# K-фильтр BS.1770 для 48 кГц: полка и ФВЧ
KB1, KA1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
KB2, KA2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]

N = lambda s: unicodedata.normalize("NFC", s)
db = lambda p: 10 * math.log10(p) if p > 1e-14 else -140.0


def tc(t):
    return f"{int(t // 60)}:{t % 60:04.1f}"


# ---------------------------------------------------------------- замер клипа
def measure(row, cache_dir):
    """Окна 0,1 с на шкале таймлайна: сырая и K-мощность стерео (сумма каналов), пик по каналам — без громкости клипа и
    без затуханий. Возвращает (w0, raw, k, peak, cover): cover — доля окна, которую клип занимает."""
    key = hashlib.sha1(f"{N(row['path'])}|{row['src_in']:.4f}|{row['dur']:.4f}|{row['speed']:.4f}|{row['tl_in']:.4f}|{RATE}"
                       .encode()).hexdigest()[:20]
    cp = os.path.join(cache_dir, key + ".npz") if cache_dir else None
    if cp and os.path.exists(cp):
        z = np.load(cp)
        return int(z["w0"]), z["raw"], z["k"], z["peak"], z["cover"]
    x = decode(row["path"], row["src_in"], row["dur"], row["speed"], RATE, stereo=True).astype(np.float64)
    m = min(len(x), int(row["dur"] * RATE))
    x = x[:m]
    if m == 0:
        z = dict(w0=0, raw=np.zeros(0), k=np.zeros(0), peak=np.zeros(0), cover=np.zeros(0))
    else:
        xk = lfilter(KB2, KA2, lfilter(KB1, KA1, x, axis=0), axis=0)
        t = row["tl_in"] + np.arange(m) / RATE
        wi = np.floor(t / WIN + 1e-9).astype(np.int64)
        w0 = int(wi[0])
        edges = np.flatnonzero(np.diff(wi)) + 1
        starts = np.concatenate([[0], edges])
        cnt = np.diff(np.concatenate([starts, [m]]))
        raw = np.add.reduceat((x ** 2).sum(1), starts) / cnt
        k = np.add.reduceat((xk ** 2).sum(1), starts) / cnt
        peak = np.maximum.reduceat(np.abs(x).max(1), starts)
        full = int(round(WIN * RATE))
        idx = wi[starts] - w0
        n = int(idx[-1]) + 1
        z = dict(w0=w0, raw=np.zeros(n), k=np.zeros(n), peak=np.zeros(n), cover=np.zeros(n))
        z["raw"][idx], z["k"][idx], z["peak"][idx], z["cover"][idx] = raw, k, peak, cnt / full
    if cp:
        np.savez(cp, **z)
    return int(z["w0"]), z["raw"], z["k"], z["peak"], z["cover"]


def fade_env(row, fi, fo, w0, n):
    """Огибающая затуханий клипа по окнам (амплитуда в середине окна)."""
    t = (w0 + np.arange(n) + 0.5) * WIN - row["tl_in"]
    e = np.ones(n)
    if fi > 0:
        e = np.minimum(e, np.clip(t / fi, 0, 1))
    if fo > 0:
        e = np.minimum(e, np.clip((row["dur"] - t) / fo, 0, 1))
    return e


# ---------------------------------------------------------------- слова исходников
class Words:
    def __init__(self, root, alias_files, maps_dir):
        self.idx = {}
        if root:
            for dp, _, fs in os.walk(root):
                for f in fs:
                    if f.endswith(".words.json") and not f.startswith("._"):
                        self.idx[N(f[:-11])] = os.path.join(dp, f)
        self.alias = {}
        if maps_dir:
            import unused
            for k, (p, off) in unused.load_maps(maps_dir).items():
                self.alias[N(k)] = (p, off)
        for a in alias_files or []:
            for k, v in json.load(open(a, encoding="utf-8")).items():
                self.alias[N(k)] = (v[0], float(v[1]))
        self.cache = {}

    def resolve(self, path):
        """Копия → (исходник, сдвиг): цепочка «номера → размытие лиц → исходник» до 4 шагов."""
        off = 0.0
        for _ in range(4):
            path = "/" + path.lstrip("/") if path.startswith("/") else path   # «//Volumes» старых раскладок
            if N(path) in self.alias:
                p, o = self.alias[N(path)]
                path, off = p, off + o
            else:
                break
        return path, off

    def of(self, path, a, b):
        """Слова исходника на [a, b) клипа (секунды файла клипа): [(начало, конец, слово)] во времени файла клипа; None — нет расшифровки."""
        p, off = self.resolve(path)
        wf = self.idx.get(N(os.path.splitext(os.path.basename(p))[0]))
        if not wf:
            return None
        if wf not in self.cache:
            self.cache[wf] = [(w["start"], w.get("end", w["start"] + 0.3), re.sub(r"[^\w]", "", w.get("word", "")))
                              for w in real_words(wf)]
        return [(s - off, e - off, w) for s, e, w in self.cache[wf] if a + off <= s < b + off]


# ---------------------------------------------------------------- основное
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("out")
    ap.add_argument("--words-root")
    ap.add_argument("--alias", action="append")
    ap.add_argument("--maps")
    ap.add_argument("--cache")
    ap.add_argument("--target", type=float)
    ap.add_argument("--report")
    args = ap.parse_args()
    if args.cache:
        os.makedirs(args.cache, exist_ok=True)
    d = load_timeline(args.project)
    tl = next((t for t in d["timelineInfos"] if t.get("timelineId") == d.get("currentTimelineId")), d["timelineInfos"][0])
    W = Words(args.words_root, args.alias, args.maps)

    clips, votes, muted = [], {}, []
    for i, tr in enumerate(tl["trackInfos"]):
        if tr.get("trackType") != 2:
            continue
        if tr.get("mute"):   # дорожка выключена в Filmora: её клипы не звучат — не меряем и не трогаем (wfp_stems их тоже пропускает)
            muted += [f"дорожка {i} выключена в проекте — клип не трогаем: {clip_row(c, 0.0)['src']} {tc(c.get('tlBegin', 0) / U)}"
                      for c in tr.get("clipList", [])]
            continue
        for c in tr.get("clipList", []):
            r = clip_row(c, 0.0)
            if r["path"]:
                votes.setdefault(i, []).append(kind_of(r["path"]))
            clips.append((i, c, r))
    track_kind = {i: max(set(v), key=v.count) for i, v in votes.items()}
    end = max(r["tl_out"] for _, _, r in clips)
    NW = int(end / WIN) + 20
    notes = list(muted)
    C = []
    for i, c, r in clips:
        if not r["path"] or not os.path.exists(r["path"]) or r["dur"] <= 0:
            notes.append(f"нет файла: дорожка {i}, {r['src']} {tc(r['tl_in'])}")
            continue
        k = kind_of(r["path"])
        if k == "голос" and track_kind.get(i) == "музыка":
            k = "музыка"
        v = effect_params(c, "audio/effect/volume")
        cur = float(v.get("VolumeGain", 0.0) or 0.0)
        if v.get("LoudnessGainEnable") and v.get("LoudnessGain") is not None:
            cur += 20 * math.log10(float(v["LoudnessGain"])) if float(v["LoudnessGain"]) > 0 else -120.0
        f = effect_params(c, "audio/effect/fade")
        fi, fo = float(f.get("FadeInTime", 0) or 0), float(f.get("FadeOutTime", 0) or 0)
        if has_keyframes(c):
            notes.append(f"ключи громкости — клип не трогаем: дорожка {i}, {r['src']} {tc(r['tl_in'])}")
            continue
        w0, raw, kk, pk, cov = measure(r, args.cache)
        C.append(dict(track=i, clip=c, row=r, kind=k, cur=cur, fi=fi, fo=fo, w0=w0, raw=raw, k=kk, peak=pk, cover=cov,
                      env=fade_env(r, fi, fo, w0, len(raw)), new=None, why="", talk=False, spans=[]))
    print(f"клипов звука: {len(C)}; " + ", ".join(f"{k} {sum(1 for x in C if x['kind'] == k)}" for k in ("живой", "голос", "музыка", "шумы")))

    def rng(x):
        """Индексы окон клипа в его теле (без затуханий, если есть хоть что-то)."""
        n = len(x["raw"])
        body = np.flatnonzero((x["env"] >= 0.99) & (x["cover"] > 0.5))
        return body if len(body) else np.arange(n)

    def p99(x, idx):
        """Пик для громкости: 99-й процентиль окон тела, но не тише самого громкого сэмпла клипа на SAT_TOP − PEAK_CLIP."""
        v = x["peak"][idx]
        p = 20 * math.log10(max(np.percentile(v, 99), 1e-9)) if len(v) else -120.0
        top = 20 * math.log10(max(float((x["peak"] * x["env"]).max()), 1e-9))
        return max(p, top - (SAT_TOP - PEAK_CLIP))

    # ---- живые клипы: разговор или вид
    for x in C:
        if x["kind"] != "живой" or x["cur"] <= MUTED:
            continue
        r = x["row"]
        ws = W.of(r["path"], r["src_in"], r["src_out"])
        if not ws:
            continue
        nw = sum(1 for _, _, w in ws if len(w) > 1)
        if nw < AL.TALK_MIN_WORDS:
            continue
        x["talk"] = True
        x["dense"] = is_talk(nw, r["src_out"] - r["src_in"])
        # слово расшифровки бывает длиннее клипа (последнее слово фразы — до конца сегмента): только внутри клипа
        x["spans"] = [(a_, b_) for a_, b_ in ((max(r["tl_in"], r["tl_in"] + (s - r["src_in"]) / r["speed"]),
                                              min(r["tl_out"], r["tl_in"] + (e - r["src_in"]) / r["speed"])) for s, e, _ in ws)
                      if b_ > a_]

    def active(x, spans=None, floor=20.0):
        """Активная громкость клипа без громкости проекта (LUFS) и сырая (дБ): окна слов (или все окна тела), не тише максимума на floor дБ."""
        body = set(rng(x).tolist())
        if spans:
            idx = sorted({w - x["w0"] for s, e in spans for w in range(int((s - 0.05) / WIN), int(math.ceil((e + 0.05) / WIN)))
                          if w - x["w0"] in body})
        else:
            idx = sorted(body)
        if not idx:
            return None, None, []
        kd = np.array([db(v) for v in x["k"][idx]])
        on = [i for i, v in zip(idx, kd) if v >= kd.max() - 20]
        on_all = [i for i, v in zip(idx, kd) if v >= kd.max() - floor]
        return K_OFF + db(x["k"][on].mean()), db(x["raw"][on].mean()), on_all

    def whole(x):
        """Громкость клипа целиком, как её меряет ГРОМКО у audit_mix (окна громче −70 после громкости проекта) — без громкости."""
        idx = rng(x)
        v = x["k"][idx]
        on = v[v > 10 ** ((-70 - K_OFF - x["cur"]) / 10)]
        return K_OFF + db(on.mean()) if len(on) else None

    talk = [x for x in C if x["talk"]]
    for x in talk:
        x["L"], x["Lraw"], x["on"] = active(x, x["spans"])
        x["pk"] = p99(x, rng(x))
    vo = [x for x in C if x["kind"] == "голос" and x["cur"] > MUTED]
    for x in vo:   # окна голоса — до 35 дБ ниже пика: тихая фраза связки тоже голос (s1 v23f 42:32 — над ней поднимался трек)
        x["L"], x["Lraw"], x["on"] = active(x, floor=VO_FLOOR)
        x["pk"] = p99(x, rng(x))
    talk = [x for x in talk if x["L"] is not None]

    # ---- цель T
    reach = sorted(x["L"] + min(PEAK_CLIP - x["pk"], x["cur"] + MAX_LIFT) for x in talk + vo)
    T = args.target if args.target is not None else max(T_RANGE[0], min(T_RANGE[1], float(np.percentile(reach, 20))))
    LIFT = DELIVER - (T - I_BELOW_T)
    print(f"подъём после Filmora до {DELIVER:.0f} LUFS — около {LIFT:+.1f} дБ")
    print(f"цель речи T = {T:.1f} LUFS (достижимо: 20-й процентиль {np.percentile(reach, 20):.1f}, медиана {np.median(reach):.1f})")

    def set_gain(x, g, why):
        x["new"], x["why"] = round(g, 2), why

    def peak_trim(x, g_full):
        """Громкие места живой речи (близко к микрофону, смех, удар), из-за которых клип стоит ниже T. → (громкость клипа,
        [[от, до, уровень]] для duck) или None. Клип встаёт на T, место без слов — ниже на свой перебор (пик ≤ PEAK_CLIP),
        место со словами — только до PT_WORD_TOP и не глубже PT_WORD_CUT: глубже слово пропадает (s2 v23a 15:17,
        «почему-то» −14 дБ), остаток — весь клип ниже T. None, если громко почти весь клип. s2 v23a: DJI_0155 (21:43, 22:10)
        и вертикаль 15:13 стояли на 8–10 дБ тише речи фильма из-за нескольких мест; s1 v23f — так же 21:34, 34:04, 38:42."""
        r = x["row"]
        raw = 20 * np.log10(np.maximum(x["peak"] * x["env"], 1e-9))      # пик окна без громкости клипа
        hot = np.flatnonzero((raw + g_full > PEAK_CLIP) & (x["cover"] > 0.5))
        if not len(hot) or len(hot) > PT_SHARE * len(raw):
            return None
        t0, t1 = r["tl_in"], r["tl_out"]
        lo_b, hi_b = (t0 + x["fi"] if x["fi"] > 0 else t0), (t1 - x["fo"] if x["fo"] > 0 else t1)
        ev = []
        for j in hot:
            a_, b_ = (x["w0"] + j) * WIN - PT_PAD, (x["w0"] + j + 1) * WIN + PT_PAD
            if ev and a_ - ev[-1][1] < 2 * PT_RAMP + 0.3:      # соседние места — одно приглушение (duck режет первый кусок)
                ev[-1][1], ev[-1][2] = max(ev[-1][1], b_), max(ev[-1][2], raw[j])
            else:
                ev.append([a_, b_, raw[j]])
        zs = []
        for e_ in ev:                                          # речь у микрофона: соседние места с тем же перебором — одна зона
            if zs and e_[0] - zs[-1][1] < PT_ZONE and abs(e_[2] - zs[-1][2]) <= PT_ZONE_DB:
                zs[-1][1], zs[-1][2] = e_[1], max(zs[-1][2], e_[2])
            else:
                zs.append(list(e_))
        for z in zs:
            a_, b_ = z[0], z[1]
            if b_ - a_ < PT_MINLEN:
                m_ = (a_ + b_) / 2
                a_, b_ = m_ - PT_MINLEN / 2, m_ + PT_MINLEN / 2
            if a_ < t0:                                        # у края клипа — внутрь, duck не берёт куски короче 0,5 с
                a_, b_ = t0, max(b_, t0 + PT_MINLEN)
            if b_ > t1:
                a_, b_ = min(a_, t1 - PT_MINLEN), t1
            if a_ < lo_b or b_ > hi_b:                         # громкое место в затухании клипа — приглушение до края, как у duck
                return None
            z[0], z[1] = a_, b_
            z.append(any(s_ < b_ and e_ > a_ for s_, e_ in x["spans"]))   # в месте есть слова
        g = g_full
        over = [z[2] + g - PT_WORD_TOP - PT_WORD_CUT for z in zs if z[3]]
        if over and max(over) > 0:
            g -= max(over)                                     # слово глубже PT_WORD_CUT не режем — ниже весь клип
        out = []
        for a_, b_, top, words in zs:
            cut = top + g - (PT_WORD_TOP if words else PEAK_CLIP)
            if cut < PT_SKIP:
                continue
            if out and a_ - out[-1][1] < 2 * PT_RAMP + 0.3:
                out[-1][1], out[-1][2] = b_, min(out[-1][2], g - cut)
            else:
                out.append([a_, b_, g - cut])
        return (g, out) if out else None

    short = []
    for x in talk + vo:
        want = T - x["L"]
        g = min(want, PEAK_CLIP - x["pk"], x["cur"] + MAX_LIFT)
        g = max(g, -MAX_CUT)
        lim = "пик" if g == PEAK_CLIP - x["pk"] and g < want - 0.05 else ("подъём" if g < want - 0.05 else "")
        if lim == "пик" and x["kind"] == "живой" and want - g >= PT_MIN:
            g_full = max(-MAX_CUT, min(want, x["cur"] + MAX_LIFT))
            tr_ = peak_trim(x, g_full)
            if tr_ and tr_[0] > g + 0.5:
                g2, x["ducks"], x["trim"] = tr_[0], tr_[1], True
                set_gain(x, g2, f"речь {x['L'] + x['cur']:.1f} → {x['L'] + g2:.1f} LUFS, громких мест {len(tr_[1])} ниже на "
                         + ", ".join(f"{g2 - l_:.1f}" for _, _, l_ in tr_[1]) + " дБ (без них клип ниже T на "
                         + f"{want - g:.1f} дБ)")
                if g2 < want - 0.05:
                    short.append((x, want - g2, "пик слова" if g2 < g_full - 0.05 else "подъём"))
                continue
        if lim:
            short.append((x, want - g, lim))
        set_gain(x, g, f"{'голос за кадром' if x['kind'] == 'голос' else 'речь'} {x['L'] + x['cur']:.1f} → {x['L'] + g:.1f} LUFS"
                 + (f" (не дотянуто {want - g:.1f} дБ: {lim})" if lim else ""))
    for x in C:
        if x["new"] is not None or x["cur"] <= MUTED or x["kind"] == "музыка":
            continue
        lv = whole(x)
        if lv is None:
            continue
        pk = p99(x, rng(x))
        top = T - (AMB_BELOW if x["kind"] == "живой" else SFX_BELOW)
        g = min(x["cur"], top - lv, PEAK_CLIP - pk)
        if g < x["cur"] - 0.05:
            set_gain(x, g, f"{'живой звук без слов' if x['kind'] == 'живой' else 'шум'} {lv + x['cur']:.1f} → {lv + g:.1f} LUFS"
                     f" (не громче T − {AMB_BELOW if x['kind'] == 'живой' else SFX_BELOW:.0f})")

    # ---- карта речи и живого звука после новых громкостей
    gain_of = lambda x: x["new"] if x["new"] is not None else x["cur"]

    def tmap(kinds, key):
        m = np.zeros(NW)
        for x in C:
            if x["kind"] in kinds and gain_of(x) > MUTED:
                n = len(x[key])
                att = np.ones(n)
                for fr, to, lvl in x.get("ducks", []) if x.get("trim") else []:   # громкие места речи тише — музыка под ними тоже
                    att[max(0, int(fr / WIN) - x["w0"]):max(0, int(math.ceil(to / WIN)) - x["w0"])] = 10 ** ((lvl - gain_of(x)) / 10)
                m[x["w0"]:x["w0"] + n] += x[key] * x["cover"] * x["env"] ** 2 * att * 10 ** (gain_of(x) / 10)
        return m
    live_k, sp_mk, sp_mr = tmap(("живой", "шумы"), "k"), tmap(("живой",), "k"), tmap(("живой",), "raw")
    vo_mk, vo_mr = tmap(("голос",), "k"), tmap(("голос",), "raw")
    cs = {k: np.concatenate([[0], np.cumsum(v)]) for k, v in (("lk", sp_mk), ("lr", sp_mr), ("vk", vo_mk), ("vr", vo_mr))}

    def loc(key, w, lo_, hi_):
        a_, b_ = max(lo_, w - h), min(hi_, w + h + 1)
        return (cs[key][b_] - cs[key][a_]) / max(b_ - a_, 1)

    h = int(1.5 / WIN)
    sp_k = np.full(NW, np.inf)                         # потолок музыки (K, LUFS) в окне под речью
    sp_raw = np.full(NW, np.inf)                       # потолок музыки (сырая мощность, дБ)
    live_u = np.zeros(NW, dtype=bool)                  # окна под живой речью (потолок — по самому строгому окну, как прежде)
    talk_segs, seg_means = [], []
    # разговор — отрезок главной видеодорожки целиком (слов источника ≥ TALK_MIN_WORDS), как у audit_mix (ТОНЕТ, ЗАПАС) и
    # auto_level.live_speech: в паузах между фразами музыка не встаёт. Под ним музыка ниже активной речи на UNDER и ниже
    # средней громкости отрезка (с паузами — так меряет ТОНЕТ) на SEG_UNDER.
    vmain = next((tr.get("clipList") for tr in tl["trackInfos"] if tr.get("trackType") == 1 and tr.get("clipList")), [])
    for c in vmain:
        r = clip_row(c, 0.0)
        ws = W.of(r["path"], r["src_in"], r["src_out"]) if r["path"] else None
        if not ws or sum(1 for _, _, w in ws if len(w) > 1) < AL.TALK_MIN_WORDS:
            continue
        a, b = int(r["tl_in"] / WIN), int(math.ceil(r["tl_out"] / WIN))
        wins = sorted({w for s0, e0, _ in ws for w in range(int((r["tl_in"] + (s0 - r["src_in"]) / r["speed"] - 0.05) / WIN),
                                                         int(math.ceil((r["tl_in"] + (e0 - r["src_in"]) / r["speed"] + 0.05) / WIN)))
                       if a <= w < b})
        if not wins or (sp_mk[wins] > 10 ** ((-70 - K_OFF) / 10)).mean() < 0.5:
            # речь в расшифровке, а живой звук заглушён или убран — не приглушать. Не «среднее > 0»: край соседнего
            # клипа на стыке (одно окно) давал «разговор» с речью −50 и потолок музыки −59 (s2 v23a 11:43, Медиатека 751
            # без звука под голосом за кадром — трек 11:42–12:23 ушёл в −40 дБ целиком)
            continue
        kd = 10 * np.log10(sp_mk[wins] + 1e-14)
        on = [w for w, v in zip(wins, kd) if v >= kd.max() - 20]
        act_k, act_r = K_OFF + db(sp_mk[on].mean()), db(sp_mr[on].mean())
        body = sp_mk[a:b]
        mean_k = K_OFF + db(body[body > 10 ** ((-70 - K_OFF) / 10)].mean()) if (body > 10 ** ((-70 - K_OFF) / 10)).any() else act_k
        lim_k = min(act_k - UNDER, mean_k - SEG_UNDER)
        A, B = max(0, int((r["tl_in"] - ATTACK) / WIN)), min(NW, int(math.ceil((r["tl_out"] + RELEASE) / WIN)))
        sp_k[A:B] = np.minimum(sp_k[A:B], lim_k)
        live_u[A:B] = True
        sp_raw[A:B] = np.minimum(sp_raw[A:B], act_r - UNDER)
        talk_segs.append((r["tl_in"], r["tl_out"]))
        seg_means.append(((r["tl_in"] + r["tl_out"]) / 2, mean_k))
    # речь звукового клипа под чужим видео (подрезка, перебивка поверх) — по окнам слов, паузы короче GAP — одна фраза
    for x in talk:
        for s0, e0 in merge([(s0, e0) for s0, e0 in x["spans"]], GAP):
            A, B = max(0, int((s0 - ATTACK) / WIN)), min(NW, int(math.ceil((e0 + RELEASE) / WIN)))
            if all(np.isfinite(sp_k[A:B])):
                continue
            a_, b_ = int(s0 / WIN), int(math.ceil(e0 / WIN))
            for w in range(A, B):                      # уровень — внутри фразы: подхват и отпуск вне клипа — тишина (s2 v23a 12:23)
                q = min(max(w, a_), b_ - 1)
                lk, lr = loc("lk", q, a_, b_), loc("lr", q, a_, b_)
                sp_k[w] = min(sp_k[w], K_OFF + db(lk) - UNDER)
                live_u[w] = True
                sp_raw[w] = min(sp_raw[w], db(lr) - UNDER)
    # голос за кадром (норма владельца 15.12): музыка на VO_UNDER + VO_MARGIN ниже голоса рядом (±1,5 с) — по K-громкости и по
    # сырой мощности (ЗАПАС у audit_mix). Голос — среднее по окнам, где он звучит, как его меряет audit_mix (окна громче −45),
    # а не по всем окнам фразы с паузами: иначе уровень голоса занижен и музыка уходит лишние 2–4 дБ вниз. Абсолютного
    # потолка нет: прежние −32 дБ на уровне выдачи уводили музыку на 22–27 дБ ниже голоса (s2 v23a — «музыки не слышно»)
    vo_on = []                                         # окна голоса всех клипов, с затуханиями: фраза в затухании — тоже голос
    for x in vo:
        kd = 10 * np.log10(x["k"] * x["env"] ** 2 + 1e-14)
        vo_on += [x["w0"] + i for i in np.flatnonzero((kd >= kd.max() - VO_FLOOR) & (x["env"] > 0.1))]
    vmask = np.zeros(NW)
    vmask[[w for w in set(vo_on) if 0 <= w < NW]] = 1.0
    cv = {k: np.concatenate([[0], np.cumsum(v)]) for k, v in (("vk", vo_mk * vmask), ("vr", vo_mr * vmask), ("n", vmask))}

    def vloc(key, w, lo_, hi_):
        """Голос рядом (±1,5 с внутри фразы) — среднее по окнам, где он звучит."""
        a_, b_ = max(lo_, w - h), min(hi_, w + h + 1)
        k_ = cv["n"][b_] - cv["n"][a_]
        if k_ < 5:                                     # рядом голоса меньше 0,5 с (край фразы) — уровень всей фразы
            a_, b_ = lo_, hi_
            k_ = cv["n"][b_] - cv["n"][a_]
        return (cv[key][b_] - cv[key][a_]) / max(k_, 1)
    vo_tk = np.full(NW, np.nan)                        # голос рядом − VO_UNDER (K и сырая) — цель музыки по энергии
    vo_tr = np.full(NW, np.nan)
    vo_phr = []                                        # фразы голоса за кадром: (первое окно, конец) — для пола начала фразы
    if vo:                                             # паузы короче VO_GAP — одна фраза и между соседними клипами голоса
        for s0, e0 in merge([(w * WIN, (w + 1) * WIN) for w in sorted(set(vo_on))], VO_GAP):
            A, B = max(0, int((s0 - VO_PRE) / WIN)), min(NW, int(math.ceil((e0 + VO_EDGE) / WIN)))
            a_, b_ = int(s0 / WIN), int(math.ceil(e0 / WIN))
            for w in range(A, B):
                q = min(max(w, a_), b_ - 1)
                vk, vr = vloc("vk", q, a_, b_), vloc("vr", q, a_, b_)
                sp_k[w] = min(sp_k[w], K_OFF + db(vk) - VO_UNDER - VO_MARGIN)
                sp_raw[w] = min(sp_raw[w], db(vr) - VO_UNDER - VO_MARGIN)
                vo_tk[w], vo_tr[w] = K_OFF + db(vk) - VO_UNDER, db(vr) - VO_UNDER
        # начала фраз — как их режет audit_mix (паузы короче 1 с — одна фраза), а не по VO_GAP
        vo_phr = [(int(s0 / WIN), int(math.ceil(e0 / WIN))) for s0, e0 in merge([(w * WIN, (w + 1) * WIN) for w in sorted(set(vo_on))], 1.0)]
    vsegs = [(int(r_["tl_in"] / WIN), int(math.ceil(r_["tl_out"] / WIN))) for r_ in (clip_row(c, 0.0) for c in vmain)]
    under = np.isfinite(sp_k)
    in_vo = np.zeros(NW, dtype=bool)
    for x in vo:
        in_vo[int(x["row"]["tl_in"] / WIN):int(math.ceil(x["row"]["tl_out"] / WIN))] = True
    act = [x["L"] + gain_of(x) for x in talk]
    ref = float(np.median(act)) if act else T
    sm = np.array(seg_means) if seg_means else np.zeros((0, 2))

    def view_ref(t):
        """Речь для вида: активная речь фильма, но не выше речи рядом (±60 с, медиана отрезков целиком — как ГРОМКО) + 1,5."""
        near = sm[np.abs(sm[:, 0] - t) < 60, 1] if len(sm) else []
        return min(ref, float(np.median(near)) + VIEW_MARGIN) if len(near) else ref
    print(f"речь фильма для видов: {ref:.1f} LUFS (активная, медиана разговорных клипов); отрезков-разговоров {len(talk_segs)}")

    # ---- музыка
    mus = [x for x in C if x["kind"] == "музыка" and x["cur"] > MUTED]
    nmus = np.zeros(NW)
    for x in mus:
        n = len(x["k"])
        nmus[x["w0"]:x["w0"] + n] += (x["env"] >= 0.5) & (x["cover"] > 0.5)
    ops = []
    duck_log = []
    for x in mus:
        n = len(x["k"])
        idx = np.arange(n)
        cs_k, cs_r = np.concatenate([[0], np.cumsum(x["k"])]), np.concatenate([[0], np.cumsum(x["raw"])])
        lo, hi = np.maximum(idx - h, 0), np.minimum(idx + h + 1, n)
        lm_k = np.array([K_OFF + db((cs_k[b] - cs_k[a]) / (b - a)) for a, b in zip(lo, hi)])   # 3-секундная громкость трека
        lm_r = np.array([db((cs_r[b] - cs_r[a]) / (b - a)) for a, b in zip(lo, hi)])
        gw = x["w0"] + idx
        lay = 10 * np.log10(np.maximum(nmus[np.clip(gw, 0, NW - 1)], 1))
        u = under[np.clip(gw, 0, NW - 1)]
        des = np.zeros(n)
        cs_l = np.concatenate([[0], np.cumsum(live_k)])
        for j in range(n):
            w = gw[j]
            if lm_k[j] < -90:
                des[j] = np.nan
                continue
            if u[j]:
                g = min(sp_k[w] - lm_k[j], sp_raw[w] - lm_r[j])
            else:
                a, b = max(0, w - h), min(NW, w + h + 1)
                lb = K_OFF + db((cs_l[b] - cs_l[a]) / (b - a))
                g = view_music(view_ref(w * WIN) - VIEW_BELOW + LIFT, lb + LIFT) - LIFT - lm_k[j]
            des[j] = max(-MAX_CUT, g - lay[j])
        body = rng(x)
        pcap = PEAK_CLIP - p99(x, body)
        des = np.minimum(des, pcap)
        ok = ~np.isnan(des)
        if not ok.any():
            continue
        view = ok & ~u
        bidx = np.flatnonzero(view & (x["env"] >= 0.99))
        G = float(np.percentile(des[bidx], 30)) if len(bidx) * WIN >= 1.0 else float(np.nanmin(des))
        t0, t1 = x["row"]["tl_in"], x["row"]["tl_out"]
        lo_b = t0 + x["fi"] if x["fi"] > 0 else t0
        hi_b = t1 - x["fo"] if x["fo"] > 0 else t1

        def runs(mask):
            out, j = [], 0
            while j < n:
                if mask[j]:
                    k = j
                    while k < n and mask[k]:
                        k += 1
                    out.append([j, k])
                    j = k
                else:
                    j += 1
            return out
        # под речью и голосом: подряд идущие окна; просвет короче MERGE_GAP не успевает подняться — внутри
        dk = []
        for a_, b_ in runs(u):
            if dk and (a_ - dk[-1][1]) * WIN < MERGE_GAP:
                dk[-1][1] = b_
            else:
                dk.append([a_, b_])
        pw = lambda v: 10 * np.log10(np.mean(10 ** (np.asarray(v) / 10)) + 1e-14)   # среднее по мощности, дБ

        def duck_level(a_, b_):
            """Уровень приглушения области. Под живой речью — самое строгое окно (запас ≥ UNDER везде). Под голосом за кадром
            (владелец 15.12) — по энергии: музыка в среднем по области на VO_UNDER ниже голоса. Минимум по окну у трека с
            динамикой (Habitat в интро s2: окна разнятся на 6–8 дБ) держал всю область на 20+ дБ ниже голоса — музыки не
            слышно; владелица одобрила ровный подъём музыки интро (проба 15.12). Два пола — как режет audit_mix: каждый
            отрезок видеоряда по своим окнам голоса не ближе MIX_MIN (ТОНЕТ, ЗАПАС: тихие последние слова фразы, s2 v23b
            28:49 и 29:04 — 7 дБ) и первые 0,5 с фразы не ближе MIX_MIN к голосу фразы (МУЗЫКА ПОД ГОЛОСОМ, начало)."""
            d_ = des[a_:b_]
            ww = np.clip(gw[a_:b_], 0, NW - 1)
            vw = np.isfinite(vo_tk[ww]) & np.isfinite(d_) & (lm_k[a_:b_] > -90)
            lw = live_u[ww] & np.isfinite(d_)
            if not vw.any():
                return float(np.nanmin(d_))
            lvl = min(pw(vo_tk[ww][vw]) - pw(lm_k[a_:b_][vw]), pw(vo_tr[ww][vw]) - pw(lm_r[a_:b_][vw])) - float(np.mean(lay[a_:b_][vw]))
            # музыка по окнам 0,1 с, без сглаживания — как её слышит проверка. Затухание выхода не считаем: приглушение, которое в
            # него заходит, режет клип, и затухание остаётся только на последнем коротком куске (wfp_patch), — музыка там
            # громче, чем с затуханием. Затухание входа остаётся на первом куске
            ein = fade_env(x["row"], x["fi"], 0.0, x["w0"], n) ** 2
            mk_, mr_ = x["k"] * ein, x["raw"] * ein

            def floor(vj, mj, v_k=None, v_r=None):
                """Уровень, при котором музыка в окнах mj ниже голоса (окна vj или заданный уровень) ровно на MIX_MIN."""
                vk_ = v_k if v_k is not None else db(vo_mk[vj].mean())
                vr_ = v_r if v_r is not None else db(vo_mr[vj].mean())
                return min(vk_ - db(mk_[mj].mean()), vr_ - db(mr_[mj].mean())) - MIX_MIN - float(np.mean(lay[mj]))
            on_ = vmask[ww] > 0
            for s_, e_ in vsegs:                           # отрезок видеоряда: голос звучит ≥ 0,5 с. Голос и музыку — по всему
                m_ = vw & on_ & (gw[a_:b_] >= s_) & (gw[a_:b_] < e_)   # промежутку от первого до последнего окна голоса,
                if m_.sum() >= 5:                          # с паузами между слогами: audit_mix меряет окнами 0,5 с, и громкая
                    k_ = np.flatnonzero(m_)                # музыка в паузе входит в запас (s2 v23b 29:04 — 9 дБ вместо 10)
                    sp_ = np.arange(a_ + k_[0], a_ + k_[-1] + 1)   # VO_MARGIN — на разброс: ТОНЕТ меряет окнами 400 мс с
                    lvl = min(lvl, floor(gw[sp_], sp_) - VO_MARGIN)  # хвостом после слога (s2 v23b 29:04 — 9,1 при расчёте 10)
            for s_, e_ in vo_phr:                          # начало фразы: первые 0,5 с голоса против голоса всей фразы
                if not (a_ <= s_ - x["w0"] < b_):
                    continue
                ph = np.arange(s_, min(e_, NW))            # голос фразы — со слоговыми паузами, как окна 0,5 с у audit_mix
                hj = np.arange(s_, min(e_, s_ + 5)) - x["w0"]
                hj = hj[(hj >= 0) & (hj < n)]
                if len(ph) and len(hj):
                    lvl = min(lvl, floor(None, hj, db(vo_mk[ph].mean()), db(vo_mr[ph].mean())))
            if lw.any():                                   # живая речь в той же области — по самому строгому окну
                lvl = min(lvl, float(np.nanmin(d_[lw])))
            return max(-MAX_CUT, min(lvl, pcap))
        reg = [[a_, b_, duck_level(a_, b_), "duck"] for a_, b_ in dk if np.isfinite(des[a_:b_]).any()]
        # виды: тихое место трека подтягивается, громкое опускается (сглажено по 1 с, держится ≥ VIEW_RUN)
        sm_ = np.full(n, np.nan)
        for j in np.flatnonzero(view):
            q = des[max(0, j - 5):j + 6]
            sm_[j] = np.nanmedian(q) if np.isfinite(q).any() else np.nan
        novo = ~in_vo[np.clip(gw, 0, NW - 1)]          # в клипе голоса за кадром трек не поднимается и в паузах
        for mask, kind in ((view & novo & (sm_ - G >= LIFT_MIN), "lift"), (view & (sm_ - G <= -DIP_MIN), "dip")):
            for a_, b_ in runs(np.nan_to_num(mask, nan=0).astype(bool)):
                if (b_ - a_) * WIN >= VIEW_RUN:
                    lvl = float(np.nanmin(des[a_:b_]))
                    reg.append([a_, b_, min(lvl, G + MAX_LIFT) if kind == "lift" else lvl, kind])
        ducks = []
        for a_, b_, lvl, kind in reg:
            if abs(lvl - G) < 1.0 or (kind == "lift" and lvl <= G):
                continue
            fr, to = max(t0, (x["w0"] + a_) * WIN), min(t1, (x["w0"] + b_) * WIN)
            A, B = max(lo_b, fr), min(hi_b, to)
            if fr < lo_b:
                A = t0
            if to > hi_b:
                B = t1
            if A <= t0 + 0.05 and B >= t1 - 0.05:
                if kind != "lift":
                    G = min(G, lvl)                # приглушение на весь клип — ниже весь клип
                continue
            if B - A < 0.5:
                if (x["fi"] > 0 and to <= lo_b) or (x["fo"] > 0 and fr >= hi_b) or kind == "lift":
                    continue                       # хвост речи в затухании трека (переход на соседний) — его гасит затухание;
                                                   # опустить весь клип — провал на виде (s1 v23f, 36:13: трек ушёл в −38 LUFS)
                fr, to = (fr, min(t1, fr + 0.6)) if fr + 0.6 <= t1 else (max(t0, to - 0.6), to)
            ducks.append([fr, to, lvl, kind])
        ducks = [d_ for d_ in ducks if abs(d_[2] - G) >= 1.0 and not (d_[3] == "lift" and d_[2] <= G)]
        # спуски соседних участков не должны задевать друг друга (wfp_patch режет первый кусок): приглушения сливаются,
        # подъём вида уступает приглушению — отступает от него и пропадает, если короче VIEW_RUN
        dd = []
        for d_ in sorted(ducks):
            while dd and d_[0] - RAMP - (dd[-1][1] + RAMP) < 0.2:
                p_ = dd[-1]
                if p_[3] != "lift" and d_[3] != "lift":
                    p_[1], p_[2] = max(p_[1], d_[1]), min(p_[2], d_[2])
                    d_ = None
                    break
                if d_[3] == "lift":
                    d_[0] = p_[1] + 2 * RAMP + 0.2
                    if d_[1] - d_[0] < VIEW_RUN:
                        d_ = None
                    break
                p_[1] = d_[0] - 2 * RAMP - 0.2
                if p_[1] - p_[0] < VIEW_RUN:
                    dd.pop()
                    continue
                break
            if d_ is not None:
                dd.append(d_)
        dd = [[a_, b_, l_] for a_, b_, l_, _ in dd]
        x["new"] = round(G, 2)
        lv_ = float(np.median(lm_k[bidx])) if len(bidx) else float(np.nanmedian(lm_k))
        x["why"] = (f"музыка на видах: трек {lv_:.1f} → {lv_ + G:.1f} LUFS (речь рядом {view_ref(x['row']['tl_in']):.1f})" if len(bidx)
                    else f"музыка под речью: трек {lv_:.1f} → {lv_ + G:.1f} LUFS")
        x["ducks"] = dd
        for fr, to, lvl in dd:
            duck_log.append((fr, to, x, lvl - G))

    # ---- правки
    for x in sorted(C, key=lambda x: (x["track"], x["row"]["tl_in"])):
        if x["new"] is None:
            continue
        r = x["row"]
        ops.append({"op": "gain", "track": x["track"], "start": round(r["tl_in"], 4), "total_db": x["new"],
                    "почему": f"{tc(r['tl_in'])} {r['src'][:40]}: {x['why']}; было {x['cur']:+.1f} дБ"})
        for fr, to, lvl in sorted(x.get("ducks", []), reverse=True):
            ops.append({"op": "duck", "track": x["track"], "start": round(r["tl_in"], 4), "from": round(fr, 2), "to": round(to, 2),
                        "db": round(lvl - x["new"], 1), "ramp": PT_RAMP if x.get("trim") else RAMP,
                        "почему": f"{tc(fr)}–{tc(to)} " + ("громкое место речи: пик клипа ≤ " + f"{PEAK_CLIP:.0f} dBFS" if x.get("trim")
                                                            else "под речью: музыка" if under[int((fr + to) / 2 / WIN)] else "вид: трек")
                        + f" {lvl - x['new']:+.1f} дБ к базе клипа"})
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(ops, f, ensure_ascii=False, indent=1)

    # ---- прогноз пика сводки (верхняя оценка: пики клипов в окне складываются)
    pk_sum = np.zeros(NW)
    for x in C:
        g = gain_of(x)
        if g <= MUTED:
            continue
        n = len(x["peak"])
        segs = [(0, n, 0.0)]
        if x.get("ducks"):
            segs = []
            for fr, to, lvl in x["ducks"]:
                segs.append((int(fr / WIN) - x["w0"], int(math.ceil(to / WIN)) - x["w0"], lvl - g))
        lin = np.full(n, 10 ** (g / 20))
        for a, b, dd_ in segs:
            if dd_:
                lin[max(0, a):max(0, b)] *= 10 ** (dd_ / 20)
        pk_sum[x["w0"]:x["w0"] + n] += x["peak"] * x["env"] * lin
    over = np.flatnonzero(pk_sum > 10 ** (-6 / 20))
    print(f"правок: {len(ops)} (громкость {sum(1 for o in ops if o['op'] == 'gain')}, приглушений {sum(1 for o in ops if o['op'] == 'duck')}); "
          f"окон с верхней оценкой пика сводки > −6 dBFS: {len(over)}")

    if args.report:
        L = [f"# Автоуровень {os.path.basename(args.project)}", "",
             f"Цель речи T = {T:.1f} LUFS (стерео); речь фильма для видов {ref:.1f} LUFS; пик клипа ≤ {PEAK_CLIP:.0f} dBFS.", "",
             "## Не дотянуто до T", ""]
        L += [f"- {tc(x['row']['tl_in'])} {x['row']['src']}: не хватает {s:.1f} дБ ({w}: "
              + ("пик клипа" if w == "пик" else f"громкое слово: глубже {PT_WORD_CUT:.0f} дБ не приглушаем" if w == "пик слова"
                 else f"подъём больше {MAX_LIFT:.0f} дБ к нынешнему — шум") + ")"
              for x, s, w in sorted(short, key=lambda z: z[0]["row"]["tl_in"])] or ["- нет"]
        L += ["", "## Клипы", "", "| время | дорожка | клип | вид | было, дБ | стало, дБ | почему |", "| --- | --- | --- | --- | --- | --- | --- |"]
        for x in sorted(C, key=lambda x: x["row"]["tl_in"]):
            if x["new"] is None:
                continue
            L.append(f"| {tc(x['row']['tl_in'])} | {x['track']} | {x['row']['src'][:34]} | {x['kind']}{' (разговор)' if x['talk'] else ''} | "
                     f"{x['cur']:+.1f} | {x['new']:+.1f} | {x['why']} |")
        trims = [(fr, to, x, l_ - x["new"]) for x in C if x.get("trim") for fr, to, l_ in x["ducks"]]
        L += ["", f"## Приглушения громких мест речи — {len(trims)}", ""]
        L += [f"- {tc(a)}–{tc(b)} дорожка {x['track']} {x['row']['src'][:34]}: {d_:+.1f} дБ" for a, b, x, d_ in sorted(trims, key=lambda z: z[0])] or ["- нет"]
        L += ["", f"## Приглушения музыки — {len(duck_log)}", ""]
        L += [f"- {tc(a)}–{tc(b)} дорожка {x['track']} {x['row']['src'][:34]}: {d_:+.1f} дБ" for a, b, x, d_ in sorted(duck_log, key=lambda z: z[0])]
        if over.size:
            L += ["", "## Верхняя оценка пика сводки > −6 dBFS", ""]
            grp, s0 = [], None
            for w in over:
                if s0 is None or w > p + 5:
                    if s0 is not None:
                        grp.append((s0, p))
                    s0 = w
                p = w
            grp.append((s0, p))
            L += [f"- {tc(a * WIN)}–{tc((b + 1) * WIN)}: до {20 * math.log10(pk_sum[a:b + 1].max()):+.1f} dBFS" for a, b in grp[:60]]
        L += ["", "## Заметки", ""] + ([f"- {n_}" for n_ in notes] or ["- нет"])
        with open(args.report, "w", encoding="utf-8") as f:
            f.write("\n".join(L) + "\n")
    print("записано:", args.out)


if __name__ == "__main__":
    main()
