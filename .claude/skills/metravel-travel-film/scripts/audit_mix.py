#!/usr/bin/env python3
"""Проверка «на слух» без слуха: слышна ли речь под музыкой и нет ли провалов.

audit_mix.py <фильм.mp4> --segments <segments.json> --base <без_музыки.mov> [--music <музыка.wav>] [--voice <голос.wav>] [--plan <plan.json>]
             [--words-root DIR] [--alias alias.json] [--out audit_mix.md]

segments.json — таблица отрезков рендера (start, end, note, src, in, out): её пишет render_plan.py рядом с фильмом.
--base — звук живых планов без музыки; --music / --voice — дорожки музыки и голоса за кадром (render_plan.py пишет их рядом).
--words-root — расшифровки исходников по словам (*.words.json): с ними проверяется разборчивость речи в готовом звуке.

Находки:
  ТОНЕТ    на отрезке с речью музыка тише речи меньше чем на 10 LU (цель 12–15) — голос «не слышно»; треки с аккордеоном
           (--plan, <данные>/музыка_тембр.json) — справка, если запас < 18 LU (владелец 23.11: «гармонист везде очень громко»)
  НЕСЛЫШНО слова исходника в расшифровке готового звука узнаются меньше чем на 60% (нужен --words-root, долго: whisper по фильму)
  ЗАПАС    на отрезке с речью энергия речи минус энергия музыки < 10 дБ (цель 12–15): 10·log10(mean(x²))
           в окнах речи (0,5 с; окно не тише максимума отрезка на 20 дБ и громче −45) на «без музыки»
           (живая речь, нужен --words-root) или на голосе за кадром против «музыки» в тех же окнах
  ГРОМКО   без речи музыка громче соседней речи больше чем на 3 LU
  ПРОВАЛ   ниже −50 dBFS дольше 0,5 с в сведённом звуке; или все дорожки (музыка, «без музыки», голос)
           тише −35 дБ подряд ≥ 1,5 с — дыра на видах, которую сведённый звук ещё не считает тишиной
  ПАУЗА    то же внутри отрезка с живой речью — пауза в разговоре, сведения, не находка
  НАЛОЖЕНИЕ голос за кадром (> −35 дБ) одновременно со звуком кадра (> −30 дБ) ≥ 0,5 с: две речи сразу (s7 v2, В5 на роликах);
           с --words-root — только если в исходнике на этом месте есть слова (нет расшифровки = нет речи), иначе это
           поезд, ветер и шаги; без --words-root — по одной энергии
  МУЗЫКА ПОД ГОЛОСОМ  под голосом за кадром (доозвучка, связки, «ранее») музыка в окнах голоса фразы ниже голоса меньше
           чем на MIX_MIN = 10 дБ (цель — VO_UNDER = 12, владелец 15.12); или в первые 0,5 с фразы ниже голоса фразы
           меньше чем на 10 дБ — приглушение опаздывает. Норма относительная: прежний потолок −32 дБ снят (s2 v23a)
  МУЗЫКА НЕ СЛЫШНА  обратная находка (владелец 15.12, «в интро музыки вообще не слышно»): трек на этом месте есть
           (музыка громче −75 дБ), но под голосом за кадром (по фразе) или под живой речью (по отрезку) он ниже голоса
           больше чем на MIX_LOST = 20 дБ — приглушение слишком глубокое
  ГОЛОС    в голосе за кадром одна фраза (≥ 3 слов) дважды в пределах 20 с или ≥ 1 с голос звучит без слов — сорванная попытка,
           оговорка или повтор дубля (whisper по дорожке голоса)
  МУЗЫКА×СЦЕНА (--plan) трек epic / energy high, а больше половины под ним — спокойные сцены не с дрона (город, дорога,
           еда, разговор); или sad/suspense на весёлых сценах. В конце отчёта — справка «музыка по сценам» по каждому cue
  ХВОСТ    фильм собран до правила стыка edge1: на стыке с растворением слышны слова из запаса 0,5 с за in/out
  ЧУЖОЙ ЗВУК отрезок из чужого смонтированного ролика (/Собраны/, /НАШИ ФОТКИ/, metravel-film-work; копии — через --alias)
           звучит громче −40 дБ: там чужая озвучка и музыка (s7 v2, «Тропа ведьм»); render_plan глушит их сам,
           кроме отрезков с "own_audio": true — такой звук должен быть нашим и нужным
Те же пороги, что у рецензента: сборщик видит их до film_gate.py request.
"""
import json, math, os, re, subprocess, sys, tempfile, unicodedata
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from auto_level import MIX_LOST, MIX_MIN, VO_UNDER, is_talk, real_words   # пороги и «разговор, а не вид» — общие с автоуровнями

a = sys.argv[1:]
film = a[0]
opt = lambda k: a[a.index(k) + 1] if k in a else None
segs = json.load(open(opt("--segments")))
base, music, voice, root, out = opt("--base"), opt("--music"), opt("--voice"), opt("--words-root"), opt("--out")
_P = lambda p: unicodedata.normalize("NFC", "/" + p.lstrip("/") if p.startswith("/") else p)
# ключи — NFC и один ведущий «/»: путь проекта Filmora (file:///…) давал «//Volumes/…», и копии размытия молча
# оставались без слов — ТОНЕТ/ЗАПАС/НЕСЛЫШНО их не видели (s1 v23f)
alias = {_P(k): v for k, v in json.load(open(opt("--alias"))).items()} if opt("--alias") else {}
def resolve(p):
    """Копия → (исходник, сдвиг) по --alias, цепочкой до 4 шагов (номера → размытие лиц → исходник)."""
    off = 0.0
    for _ in range(4):
        if _P(p) not in alias: break
        p, o = alias[_P(p)]; off += float(o)
    return p, off
N = lambda x: re.sub(r"[^\w]", "", unicodedata.normalize("NFC", x).lower().replace("ё", "е"))
idx = {}
if root:
    for dp, _, fs in os.walk(root):
        for f in fs:
            if f.endswith(".words.json") and not f.startswith("._"): idx[unicodedata.normalize("NFC", f[:-11])] = os.path.join(dp, f)
def src_words(s):
    """Слова исходника на отрезке (вертикальные/размытые копии — через --alias). None — расшифровки нет."""
    p, off = resolve(s["src"])
    w = idx.get(unicodedata.normalize("NFC", os.path.splitext(os.path.basename(p))[0]))
    if not w: return None
    return [N(x["word"]) for x in real_words(w) if s["in"] + off <= x["start"] < s["out"] + off]   # без галлюцинаций whisper

def lufs_series(path, step=0.4):
    """Кратковременная громкость (M, окно 400 мс) по всему файлу: [(t, lufs)]."""
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", path, "-vn", "-af", "ebur128=metadata=1,ametadata=print:key=lavfi.r128.M",
                        "-f", "null", "-"], capture_output=True, text=True)
    out_, t_ = [], None                       # пары «время — значение» строго по кадру: у части кадров метки нет
    for line in (r.stdout + r.stderr).splitlines():
        m = re.search(r"pts_time:([\d.]+)", line)
        if m: t_ = float(m.group(1)); continue
        m = re.search(r"lavfi\.r128\.M=(-?[\d.]+|-inf)", line)
        if m and t_ is not None: out_.append((t_, float(m.group(1)) if m.group(1) != "-inf" else -120.0)); t_ = None
    return out_

WIN = 0.5                                   # окно 0,5 с: 4000 сэмплов при 8 кГц, как у рецензента
def rms_windows(path):
    """RMS (дБ) по окнам 0,5 с, моно 8 кГц: [дБ, ...], индекс окна i = время i*0.5 с. Нет файла — []."""
    if not path or not os.path.exists(path): return []
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", path, "-vn", "-af",
                        "aformat=channel_layouts=mono,aresample=8000,asetnsamples=n=4000:p=0,astats=metadata=1:reset=1,"
                        "ametadata=print:key=lavfi.astats.Overall.RMS_level", "-f", "null", "-"], capture_output=True, text=True)
    v = re.findall(r"lavfi\.astats\.Overall\.RMS_level=(-?inf|-?[\d.]+)", r.stdout + r.stderr)
    return [max(float(x), -120.0) for x in v]

def energy_db(w, i0, i1, mask=None):
    """Энергия отрезка 10·log10(mean(x²)) по окнам [i0, i1) (mask — только эти окна)."""
    idx_ = [i for i in range(max(0, i0), min(len(w), i1)) if mask is None or mask(i)]
    if not idx_: return -120.0
    return 10 * math.log10(sum(10 ** (w[i] / 10) for i in idx_) / len(idx_) + 1e-12)

def mean_db(series, a0, b0):
    v = [m for t, m in series if a0 <= t < b0 and m > -70]
    if not v: return -99.0
    import math
    return 10 * math.log10(sum(10 ** (m / 10) for m in v) / len(v))

F = []; SPEECH = {}
S_base = lufs_series(base) if base else []
S_mus = lufs_series(music) if music else []
S_voi = lufs_series(voice) if voice else []
R_base, R_mus, R_voi = rms_windows(base), rms_windows(music), rms_windows(voice)
at = lambda w, i: w[i] if i < len(w) else -120.0
MUS_ON = -75.0                              # музыка на месте есть (трек стоит в плане, хоть и приглушён) — громче этого, дБ
TALK_SEGS = []                              # отрезки с живой речью: пауза в разговоре — сведения, а не ПРОВАЛ
def speech_mask(w, i0, i1):
    """Окна речи отрезка: не тише максимума отрезка на 20 дБ и громче −45 дБ (рецензент 21.11)."""
    top = max((at(w, i) for i in range(i0, i1)), default=-120.0)
    return lambda i: at(w, i) > -45 and at(w, i) >= top - 20
for s in segs:                              # ЗАПАС: энергия речи против энергии музыки в моменты речи
    i0, i1 = int(round(s["start"] / WIN)), int(round(s["end"] / WIN))
    if i1 - i0 < 2 or not R_mus: continue
    sw = src_words(s) if root else None
    nw = len([w for w in sw if len(w) > 1]) if sw else 0
    live_talk = is_talk(nw, s["end"] - s["start"]) and bool(R_base)
    if live_talk: TALK_SEGS.append((s["start"], s["end"]))   # и при голосе за кадром на том же отрезке (s3 «три часа дня»)
    vo_on = speech_mask(R_voi, i0, i1)
    if R_voi and sum(1 for i in range(i0, i1) if vo_on(i)) >= 2:       # голос за кадром: тизер, «ранее», связки
        ev, emv = energy_db(R_voi, i0, i1, vo_on), energy_db(R_mus, i0, i1, vo_on)
        if emv > -60 and ev - emv < MIX_MIN:
            F.append((s["start"], "ЗАПАС", s["note"], f"голос за кадром {ev:.1f}, музыка {emv:.1f} дБ — запас {ev - emv:.1f} (нужно ≥ {MIX_MIN:.0f}, цель 12–15)", round(ev - emv, 1)))
        continue
    if live_talk:                               # речь, а не вид: галлюцинации whisper отсеяны в src_words
        on = speech_mask(R_base, i0, i1)
        if sum(1 for i in range(i0, i1) if on(i)) < 2: continue
        eb, em = energy_db(R_base, i0, i1, on), energy_db(R_mus, i0, i1, on)
        if em > -60 and eb - em < MIX_MIN:
            F.append((s["start"], "ЗАПАС", s["note"], f"речь {eb:.1f}, музыка {em:.1f} дБ — запас {eb - em:.1f} (нужно ≥ {MIX_MIN:.0f}, цель 12–15)", round(eb - em, 1)))
        elif em > MUS_ON and eb - em > MIX_LOST:
            F.append((s["start"], "МУЗЫКА НЕ СЛЫШНА", s["note"], f"речь {eb:.1f}, музыка {em:.1f} дБ — ниже речи на {eb - em:.1f} "
                      f"(больше {MIX_LOST:.0f}; цель 12–15)", round(eb - em, 1)))

# МУЗЫКА ПОД ГОЛОСОМ и МУЗЫКА НЕ СЛЫШНА: под голосом за кадром (доозвучка, связки, «ранее») музыка ниже голоса на
# VO_UNDER ≈ 12 дБ (норма владельца 15.12; заменила потолок −32 дБ от 23.11, при котором музыки в интро s2 не было слышно) —
# энергия голоса и «музыки» в окнах, где звучит голос (> −45 дБ), по каждой фразе (паузы < 1 с — одна фраза).
# Запас < MIX_MIN — голос тонет; > MIX_LOST — музыки не слышно, если трек на этом месте вообще есть (громче MUS_ON)
def fine_db(path, t0, dur, win=0.05):
    """RMS (дБ) окнами 50 мс на отрезке [t0, t0+dur], моно 8 кГц."""
    if not path or not os.path.exists(path): return []
    n = int(8000 * win)
    r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-ss", f"{t0:.3f}", "-t", f"{dur:.3f}", "-i", path, "-vn", "-af",
                        f"aformat=channel_layouts=mono,aresample=8000,asetnsamples=n={n}:p=0,astats=metadata=1:reset=1,"
                        "ametadata=print:key=lavfi.astats.Overall.RMS_level", "-f", "null", "-"], capture_output=True, text=True)
    return [max(float(x), -120.0) for x in re.findall(r"lavfi\.astats\.Overall\.RMS_level=(-?inf|-?[\d.]+)", r.stdout + r.stderr)]
if R_voi and R_mus:
    i, nv = 0, len(R_voi)
    while i < nv:
        if R_voi[i] <= -45: i += 1; continue
        j, gap = i, 0
        while j < nv and (R_voi[j] > -45 or gap < 2):
            gap = 0 if R_voi[j] > -45 else gap + 1; j += 1
        on_ = [k for k in range(i, j) if R_voi[k] > -45]
        if on_:                                          # s6 v12: приглушение опаздывает на 0,15–0,5 с — первые слова над музыкой;
            t0_ = max(0.0, on_[0] * WIN - 0.5)            # окна 0,5 с этого не видят: начало фразы — окнами 50 мс
            fv, fm = fine_db(voice, t0_, 1.5), fine_db(music, t0_, 1.5)
            k0 = next((k for k, v_ in enumerate(fv) if v_ > -45), None)
            ev_ = energy_db(R_voi, i, j, lambda k: R_voi[k] > -45)   # голос фразы: первый слог тише, мерить по нему — занижать
            if k0 is not None and fm:
                head = fm[k0:k0 + 10]                    # первые 0,5 с голоса — энергия, без мгновенных пиков
                top_ = 10 * math.log10(sum(10 ** (x / 10) for x in head) / len(head) + 1e-12) if head else -120.0
                if top_ > MUS_ON and ev_ - top_ < MIX_MIN:
                    sg_ = next((x for x in segs if x["start"] <= t0_ + k0 * 0.05 < x["end"]), None)
                    F.append((t0_ + k0 * 0.05, "МУЗЫКА ПОД ГОЛОСОМ", sg_["note"] if sg_ else "", f"начало фразы: первые 0,5 с голоса музыка {top_:.1f} дБ "
                              f"при голосе фразы {ev_:.1f} — ниже на {ev_ - top_:.1f} (нужно ≥ {MIX_MIN:.0f}) — приглушение опаздывает", round(ev_ - top_, 1)))
        if len(on_) >= 2:
            em_ = energy_db(R_mus, i, j, lambda k: k in set(on_))
            ev_ = energy_db(R_voi, i, j, lambda k: k in set(on_))
            sg_ = next((x for x in segs if x["start"] <= i * WIN < x["end"]), None)
            if em_ > MUS_ON and ev_ - em_ < MIX_MIN:
                F.append((i * WIN, "МУЗЫКА ПОД ГОЛОСОМ", sg_["note"] if sg_ else "", f"голос {ev_:.1f}, музыка {em_:.1f} дБ под голосом за кадром "
                          f"{(j - i) * WIN:.1f} с — ниже на {ev_ - em_:.1f} (нужно ≥ {MIX_MIN:.0f}, цель {VO_UNDER:.0f})", round(ev_ - em_, 1)))
            elif em_ > MUS_ON and ev_ - em_ > MIX_LOST:
                F.append((i * WIN, "МУЗЫКА НЕ СЛЫШНА", sg_["note"] if sg_ else "", f"голос {ev_:.1f}, музыка {em_:.1f} дБ под голосом за кадром "
                          f"{(j - i) * WIN:.1f} с — ниже на {ev_ - em_:.1f} (больше {MIX_LOST:.0f}; цель {VO_UNDER:.0f})", round(ev_ - em_, 1)))
        i = j

n_w = max(len(R_base), len(R_mus), len(R_voi))   # ПРОВАЛ на видах: все дорожки тише −35 дБ подряд ≥ 1,5 с
HOLES = []
if R_mus and R_base:
    i = 0
    while i < n_w:
        if all(at(w, i) < -35 for w in (R_mus, R_base, R_voi or [])):
            j = i
            while j < n_w and all(at(w, j) < -35 for w in (R_mus, R_base, R_voi or [])): j += 1
            if (j - i) * WIN >= 1.5:
                HOLES.append((i * WIN, j * WIN))
                note = next((x["note"] for x in segs if x["start"] <= i * WIN < x["end"]), "")
                talk = any(t0 <= i * WIN < t1 for t0, t1 in TALK_SEGS)
                F.append((i * WIN, "ПАУЗА" if talk else "ПРОВАЛ", note, f"{(j - i) * WIN:.1f} с все дорожки тише −35 дБ"
                          + (" — пауза в разговоре, сведения" if talk else " (музыка, без музыки, голос)"), None))
            i = j
        else:
            i += 1

TALKLEV = []                                   # (начало, конец, кусок, речь, музыка) — для справки по тембру (аккордеон)
for s in segs:
    a0, b0 = s["start"] + 0.3, s["end"] - 0.3
    if b0 - a0 < 1: continue
    vo = mean_db(S_voi, a0, b0); sw = src_words(s) if root else None
    live = (sw is not None and len(sw) >= 3) or not root   # от 3 слов, без порога плотности: короткая реплика на длинном
    talking = vo > -35 or live                  # виде — тоже речь (рецензент 22.11); галлюцинации whisper отсеяны в src_words
    sp = max(mean_db(S_base, a0, b0) if live else -99, vo)
    mu = mean_db(S_mus, a0, b0)
    if vo > -35 and vo >= sp - 0.01:            # голос за кадром: музыку меряем в те же моменты, а не по всему отрезку —
        on_t = {round(t, 1) for t, m in S_voi if a0 <= t < b0 and m > -45}   # хвост фразы в 0,3 с на виде под музыкой (s1 v21, 41:00.7)
        mu = mean_db([(t, m) for t, m in S_mus if round(t, 1) in on_t], a0, b0) if len(on_t) * 0.1 >= 0.5 else -99.0
    if talking and sp > -40 and mu > -60 and sp - mu < 10:
        F.append((s["start"], "ТОНЕТ", s["note"], f"речь {sp:.1f}, музыка {mu:.1f} LUFS — разница {sp - mu:.1f} LU (нужно ≥ 10)", round(sp - mu, 1)))
    if not talking and mu > -60:
        SPEECH.setdefault("quiet", []).append((s, mu))
    if talking and sp > -40: SPEECH.setdefault("talk", []).append((s["start"], sp))
    if talking and sp > -40 and mu > -60: TALKLEV.append((s["start"], s["end"], s["note"], sp, mu))

for s, mu in SPEECH.get("quiet", []):           # музыка без речи против ближайшей настоящей речи (±60 с), а не шума соседнего плана
    near = [v for t, v in SPEECH.get("talk", []) if abs(t - s["start"]) < 60]
    ref = sorted(near)[len(near) // 2] if near else -14.0
    if mu - ref > 3: F.append((s["start"], "ГРОМКО", s["note"], f"музыка без речи {mu:.1f}, речь рядом {ref:.1f} LUFS", None))
r = subprocess.run(["ffmpeg", "-nostdin", "-hide_banner", "-i", film, "-vn", "-af", "silencedetect=n=-50dB:d=0.5", "-f", "null", "-"], capture_output=True, text=True)
for st, du in zip(re.findall(r"silence_start: ([\d.]+)", r.stderr), re.findall(r"silence_duration: ([\d.]+)", r.stderr)):
    if any(h0 - 0.5 <= float(st) <= h1 for h0, h1 in HOLES): continue   # уже названо как дыра по дорожкам
    F.append((float(st), "ПРОВАЛ", "", f"{float(du):.1f} с ниже −50 dBFS", None))

if root and "--no-asr" not in a:             # разборчивость: whisper по готовому звуку против слов исходника
    T = tempfile.mkdtemp()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", film, "-vn", "-ac", "1", "-ar", "16000", T + "/a.wav"], check=True)
    subprocess.run(["mlx_whisper", T + "/a.wav", "--model", "mlx-community/whisper-large-v3-turbo", "--language", "ru", "--output-format", "json",
                    "--output-dir", T, "--condition-on-previous-text", "False", "--word-timestamps", "True", "--verbose", "False"], capture_output=True)
    got = [(N(w["word"]), w["start"]) for x in json.load(open(T + "/a.json"))["segments"] for w in x.get("words", [])]
    for s in segs:
        src = src_words(s)
        if not src: continue
        src = [w for w in src if len(w) > 2]
        if len(src) < 6: continue
        heard = {w for w, t in got if s["start"] - 1 <= t <= s["end"] + 1}
        rec = sum(1 for w in src if w in heard) / len(src)
        if rec < 0.6: F.append((s["start"], "НЕСЛЫШНО", s["note"], f"узнано {rec:.0%} слов исходника ({len(src)} слов)", None))

# НАЛОЖЕНИЕ: голос за кадром поверх звука кадра — по окнам 0,5 с, подряд идущие окна — одна находка
seg_at = lambda t: next((x for x in segs if x["start"] <= t < x["end"]), None)
def words_at(sg, t0, t1):
    """Есть ли слова исходника в окне фильма [t0, t1) (None — расшифровки нет)."""
    if not sg or not root: return None
    p, off = resolve(sg["src"])
    w = idx.get(unicodedata.normalize("NFC", os.path.splitext(os.path.basename(p))[0]))
    if not w: return None
    a0, b0 = sg["in"] + off + (t0 - sg["start"]), sg["in"] + off + (t1 - sg["start"])
    return any(a0 - 0.2 <= x["start"] < b0 + 0.2 for x in real_words(w))
if R_voi and R_base:
    i, n_o = 0, min(len(R_voi), len(R_base))
    while i < n_o:
        if at(R_voi, i) > -35 and at(R_base, i) > -30:
            j = i
            while j < n_o and at(R_voi, j) > -35 and at(R_base, j) > -30: j += 1
            sg = seg_at(i * WIN); hw = words_at(sg, i * WIN, j * WIN)
            if hw or (hw is None and not root):   # расшифровки есть только у клипов с речью: нет файла — нет речи
                F.append((i * WIN, "НАЛОЖЕНИЕ", sg["note"] if sg else "", f"{(j - i) * WIN:.1f} с голос за кадром {max(at(R_voi, k) for k in range(i, j)):.0f} дБ"
                          f" поверх звука кадра {max(at(R_base, k) for k in range(i, j)):.0f} дБ" + (" — в исходнике речь" if hw else ""), None))
            i = j
        else:
            i += 1

# ХВОСТ: фильм собран до правила стыка edge1 (render_plan ASIG; в segments.json нет "asig") — звук кусков на стыке с
# растворением брал запас 0,5 с за in/out, и слова исходника оттуда слышны («…смысл» s5, «…тракали» s6, «…менького» s7)
HND_ = 0.5
for j, sg in enumerate(segs):
    if sg.get("asig") or not root: continue
    if j > 0 and segs[j - 1].get("xfade", 0) > 0:
        w = src_words(dict(sg, out=sg["in"], **{"in": max(0.0, sg["in"] - HND_)}))
        if w and at(R_base, int((sg["start"] - 0.5) / WIN)) > -45: F.append((sg["start"], "ХВОСТ", sg["note"], f"до in исходника слышно «{' '.join(w)[:40]}» — пересобрать звук (render_plan с edge1)", None))
    if sg.get("xfade", 0) > 0 and j + 1 < len(segs):
        w = src_words(dict(sg, **{"in": sg["out"], "out": sg["out"] + HND_}))
        if w and at(R_base, int(sg["end"] / WIN)) > -45: F.append((sg["end"], "ХВОСТ", sg["note"], f"после out исходника слышно «{' '.join(w)[:40]}» — пересобрать звук (render_plan с edge1)", None))

# ГОЛОС: в нарезанном голосе за кадром одна и та же фраза дважды подряд — сорванная попытка и повтор или дубль вставлен
# дважды (владелец 22.11, s3 v18: «ранее 2» из сорванных попыток, 7-1 «мимо Монпорта» дважды). whisper по дорожке голоса,
# кеш по хешу файла рядом с ней; --no-voice-asr — пропустить
if voice and os.path.exists(voice) and "--no-voice-asr" not in a:
    import hashlib
    hv = hashlib.md5(open(voice, "rb").read()).hexdigest()[:12]
    cp = os.path.splitext(voice)[0] + f".слова_{hv}.json"
    if not os.path.exists(cp):
        T = tempfile.mkdtemp()
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", voice, "-ac", "1", "-ar", "16000", T + "/v.wav"], check=True)
        subprocess.run(["mlx_whisper", T + "/v.wav", "--model", "mlx-community/whisper-large-v3-turbo", "--language", "ru", "--output-format", "json",
                        "--output-dir", T, "--condition-on-previous-text", "False", "--word-timestamps", "True", "--verbose", "False"], capture_output=True)
        if os.path.exists(T + "/v.json"): json.dump(json.load(open(T + "/v.json")), open(cp, "w"), ensure_ascii=False)
    if os.path.exists(cp):
        from auto_level import HALLU
        vw = [(N(x["word"]), x["start"]) for y in json.load(open(cp))["segments"] if not HALLU.search(y.get("text", "")) for x in y.get("words", [])]
        vw = [(w, t) for w, t in vw if w and at(R_voi, int(t / WIN)) > -45]     # слова там, где голос и правда звучит
        seen = set(); K = 3
        for i in range(len(vw) - K + 1):
            g = tuple(w for w, _ in vw[i:i + K])
            if any(len(w) < 2 for w in g): continue
            for j in range(i + K, len(vw) - K + 1):
                if vw[j][1] - vw[i][1] > 20: break
                if tuple(w for w, _ in vw[j:j + K]) == g and (vw[i][1] // 5) not in seen:
                    seen.add(vw[i][1] // 5)
                    F.append((vw[i][1], "ГОЛОС", next((x["note"] for x in segs if x["start"] <= vw[i][1] < x["end"]), ""),
                              f"«{' '.join(g)}» дважды: {vw[i][1]:.1f} и {vw[j][1]:.1f} с фильма — сорванная попытка или повтор дубля", None))
                    break
        # голос звучит, а слов нет: whisper склеивает повтор («мимо Монпорта» s7 — одно вхождение) и пропускает оговорку
        # («самые вкусные … устрицы» — 4,5 с без слов): дорожка голоса громче −40 дБ ≥ 1 с между словами
        ws_ = sorted(t for _, t in vw)
        allw = sorted(x["start"] for y in json.load(open(cp))["segments"] for x in y.get("words", []))
        for t0, t1 in zip(allw, allw[1:]):
            if t1 - t0 < 1.5: continue
            win_ = [k for k in range(int((t0 + 0.4) / WIN), int((t1 - 0.2) / WIN))]
            loud = [k for k in win_ if at(R_voi, k) > -40]
            if win_ and len(loud) * WIN >= 1.0 and len(loud) >= 0.6 * len(win_):
                F.append((t0, "ГОЛОС", next((x["note"] for x in segs if x["start"] <= t0 < x["end"]), ""),
                          f"{len(loud) * WIN:.1f} с голос звучит без слов между {t0:.1f} и {t1:.1f} с — оговорка, сорванная попытка или склеенный дубль", None))

# МУЗЫКА×СЦЕНА (--plan): характер трека по тегам Epidemic (genre, mood, energy в mp3) против сцен под ним — «героическая
# музыка под дорогой в посёлке» (владелец 22.11, s3 Journey Begins: epic/high на «дорога, поля, маки, деревни»)
MUSIC_REF = []
CALM = re.compile(r"город|посёл|посел|деревн|улиц|дорог|обед|завтрак|ужин|кафе|еда|мидии|устриц|сидр|магазин|отел|вокзал|поезд|метро|такси|"
                  r"рассказ|Сергей\s*[:—–-]|Юля\s*[:—–-]|разговор|кухн|номер|альберг|автобус", re.I)
EPIC_OK = re.compile(r"дрон|сверху|вершин|полёт|полет|обрыв|утёс|утес|игла|арка|панорам|интро|тизер|финал|закат|рассвет", re.I)
HAPPY = re.compile(r"\b(зайк|заек|зайч|кролик|смех|смеш|весел|ура\b|праздник|танц|радост|сидр|морожен|пляж)", re.I)
DARK_M = re.compile(r"sad|suspense|dark|tense|melanchol|mysterious|eerie|somber|sombre", re.I)
ACC, ACC_REF = None, []
if opt("--plan"):
    PL = json.load(open(opt("--plan"))); SRC = PL["sources"]
    _tp = os.path.join(os.path.dirname(os.path.abspath(opt("--plan"))), "..", "данные", "музыка_тембр.json")   # список тембра (render_plan)
    if os.path.exists(_tp):
        _T = json.load(open(_tp)); ACC = ([x.lower() for x in _T.get("аккордеон", [])], float(_T.get("запас_под_речью_LU", 18.0)))
    def film_t(si, tt):
        p_ = SRC[si]
        r_ = next((x for x in segs if x["src"] == p_ and x["in"] - 0.01 <= tt <= x["out"] + 0.01), None)
        return None if r_ is None else r_["start"] + (tt - r_["in"]) * (r_["end"] - r_["start"]) / max(r_["out"] - r_["in"], 1e-6)
    tagc = {}
    def tags(f_):
        if f_ not in tagc:
            r_ = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format_tags", "-of", "json", f_], capture_output=True, text=True)
            tg = {k.lower(): v for k, v in (json.loads(r_.stdout or "{}").get("format", {}).get("tags", {}) or {}).items()}
            tagc[f_] = {k: tg.get(k, "") for k in ("title", "genre", "mood", "energy", "tbpm")}
        return tagc[f_]
    drone = lambda x: bool(re.fullmatch(r"DJI_\d{4}\.MP4", os.path.basename(resolve(x["src"])[0]), re.I))
    for c in (PL.get("music") or {}).get("cues", []):
        f_ = c.get("file", "")
        if f_.lower().endswith(".wav") or not os.path.exists(f_): continue          # голос за кадром и звуки — не музыка
        t0, t1 = film_t(*c["a"]), film_t(*c["b"])
        if t0 is None or t1 is None or t1 <= t0: continue
        tg = tags(f_); under = [(max(t0, x["start"]), min(t1, x["end"]), x) for x in segs if x["end"] > t0 and x["start"] < t1]
        tot = sum(b_ - a_ for a_, b_, _ in under) or 1
        calm = sum(b_ - a_ for a_, b_, x in under if CALM.search(x["note"]) and not EPIC_OK.search(x["note"]) and not drone(x))
        happy = sum(b_ - a_ for a_, b_, x in under if HAPPY.search(x["note"]))
        notes = []
        for _, _, x in under:
            n_ = re.sub(r"^\S+\s", "", x["note"])[:28]
            if n_ not in notes: notes.append(n_)
        MUSIC_REF.append((t0, t1, tg, notes))
        if ACC and any(x in os.path.basename(f_).lower() for x in ACC[0]):     # аккордеон (владелец 23.11): под речью запас ≥ 18 LU — справка
            for a_, b_, n_, sp_, mu_ in TALKLEV:
                if b_ > t0 and a_ < t1 and sp_ > -30 and sp_ - mu_ < ACC[1]:   # тише −30 — вид с обрывком речи, не разговор
                    ACC_REF.append((a_, n_, f"«{tg['title'] or os.path.basename(f_)}» под речью: речь {sp_:.1f}, музыка {mu_:.1f} — {sp_ - mu_:.1f} LU (для аккордеона нужно ≥ {ACC[1]:.0f})"))
        moods = [m.strip().lower() for m in re.split(r"[,;]", tg["mood"]) if m.strip()]
        hot = "epic" in moods or tg["energy"].lower() == "high"
        dark = bool(moods) and bool(DARK_M.search(moods[0]))        # у Epidemic первое настроение — главное
        if hot and calm / tot >= 0.5:
            F.append((t0, "МУЗЫКА×СЦЕНА", "", f"«{tg['title'] or os.path.basename(f_)}» ({tg['mood']}, energy {tg['energy']}) — {calm / tot:.0%} под ним спокойные сцены: {', '.join(notes[:5])}", None))
        if dark and happy / tot >= 0.3:
            F.append((t0, "МУЗЫКА×СЦЕНА", "", f"«{tg['title'] or os.path.basename(f_)}» ({tg['mood']}) на весёлых сценах ({happy / tot:.0%}): {', '.join(notes[:5])}", None))

# ЧУЖОЙ ЗВУК: отрезок чужого ролика слышен в «без музыки»
FOREIGN = re.compile(r"/Собраны/|/НАШИ ФОТКИ/|metravel-film-work", re.I)
if R_base:
    for sg in segs:
        p = sg["src"]; q = resolve(p)[0]
        if not (FOREIGN.search(p) or FOREIGN.search(q)): continue
        i0, i1 = int(round(sg["start"] / WIN)), int(round(sg["end"] / WIN))
        e = energy_db(R_base, i0, i1)
        if e > -40:
            F.append((sg["start"], "ЧУЖОЙ ЗВУК", sg["note"], f"звук ролика «{os.path.basename(q)}» {e:.0f} дБ (нужно ≤ −40: глушить; свой — \"own_audio\": true)", None))

F.sort()
tc = lambda x: f"{int(x // 60)}:{x % 60:04.1f}"
lines = [f"# Проверка на слух: {os.path.basename(film)}, находок {len(F)}", ""]
for k in ["ЧУЖОЙ ЗВУК", "ХВОСТ", "ГОЛОС", "МУЗЫКА ПОД ГОЛОСОМ", "МУЗЫКА НЕ СЛЫШНА", "МУЗЫКА×СЦЕНА", "НАЛОЖЕНИЕ", "ТОНЕТ", "ЗАПАС", "НЕСЛЫШНО", "ГРОМКО", "ПРОВАЛ", "ПАУЗА"]:
    rows = [f for f in F if f[1] == k]
    lines += [f"## {k} — {len(rows)}"] + ([f"- {tc(t)} «{n[:44]}»: {x}" for t, _, n, x, _ in rows] or ["- нет"]) + [""]
if ACC_REF:                                    # справка: аккордеон под речью громче, чем стоит (владелец 23.11: «гармонист очень громко»)
    lines += [f"## Аккордеон под речью — запас < {ACC[1]:.0f} LU (справка)"] + [f"- {tc(a_)} «{n_[:46]}»: {t_}" for a_, n_, t_ in sorted(set(ACC_REF))] + [""]
if MUSIC_REF:                                  # справка: какая музыка под какими сценами (для рецензента)
    lines += ["## Музыка по сценам (справка)"] + [f"- {tc(a_)}–{tc(b_)} «{tg['title']}» — {tg['genre']}; {tg['mood']}; energy {tg['energy']}; "
                                                  f"{tg['tbpm']} bpm: {', '.join(n_[:6])}" for a_, b_, tg, n_ in sorted(MUSIC_REF, key=lambda z: z[0])] + [""]
txt = "\n".join(lines)
if out:
    open(out, "w").write(txt)
    # машиночитаемо — для сборки: сколько опустить музыку на отрезке (до разницы 12 LU)
    json.dump([{"start": t, "kind": k, "note": n, "smr": v} for t, k, n, _, v in F], open(os.path.splitext(out)[0] + ".json", "w"), ensure_ascii=False, indent=1)
print(txt)
