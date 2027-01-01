"""Printable sticker envelope for a museum passport: two nets and an assembly sheet.

The net is described once, in millimetres on an A4 portrait sheet, printed side up:

    front panel  (upright; its top edge is the mouth of the envelope)
    ---- fold ----
    back panel   (glued to the last page) with a glue flap on either side
    ---- fold ----
    closing flap (tucks behind the front panel)

The passport itself may be printed on A3 (an A4 book) or reduced onto A4 (an A5
book), so the same net is drawn at full size and at the ISO ratio 1/sqrt(2).
"""
import math

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas

INK = colors.HexColor('#3a3a3a')
MUTED = colors.HexColor('#636363')
SAGE = colors.HexColor('#547769')
RULE = colors.HexColor('#e6dfd5')
IVORY = colors.HexColor('#fff8f3')

# Finished size of the envelope for the A4 book; the last page reserves this exact slot.
WIDTH, HEIGHT = 160, 110
FRONT = HEIGHT - 3  # The lower front edge leaves the mouth easy to find and tuck into.
SIDE, CLOSING = 15, 40
LEFT, BOTTOM = (210 - WIDTH) / 2, 18
RIGHT = LEFT + WIDTH
FOLD_CLOSING = BOTTOM + CLOSING
FOLD_FRONT = FOLD_CLOSING + HEIGHT
TOP = FOLD_FRONT + FRONT
A5_SCALE = 1 / math.sqrt(2)
PRINTER_MARGIN = 5
RULER = 50

SIDE_FLAPS = [
    [(x, FOLD_FRONT - 4), (x + d * SIDE, FOLD_FRONT - 10), (x + d * SIDE, FOLD_CLOSING + 13), (x, FOLD_CLOSING + 7)]
    for x, d in ((LEFT, -1), (RIGHT, 1))
]
# Narrower than the gap between the folded side flaps, so it slides in without catching them.
CLOSING_FLAP = [(LEFT + 2, FOLD_CLOSING), (LEFT + 17, FOLD_CLOSING - 12), (LEFT + 18, BOTTOM + 3), (LEFT + 21, BOTTOM),
                (RIGHT - 21, BOTTOM), (RIGHT - 18, BOTTOM + 3), (RIGHT - 17, FOLD_CLOSING - 12), (RIGHT - 2, FOLD_CLOSING)]
FRONT_PANEL = [(LEFT, FOLD_FRONT), (LEFT, TOP), (RIGHT, TOP), (RIGHT, FOLD_FRONT)]
BACK_PANEL = [(LEFT, FOLD_CLOSING), (LEFT, FOLD_FRONT), (RIGHT, FOLD_FRONT), (RIGHT, FOLD_CLOSING)]
OUTLINE = [*FRONT_PANEL, *SIDE_FLAPS[1], (RIGHT, FOLD_CLOSING), *reversed(CLOSING_FLAP),
           (LEFT, FOLD_CLOSING), *reversed(SIDE_FLAPS[0])]
FOLDS = [((LEFT, FOLD_FRONT), (RIGHT, FOLD_FRONT)), ((LEFT + 2, FOLD_CLOSING), (RIGHT - 2, FOLD_CLOSING)),
         (SIDE_FLAPS[0][0], SIDE_FLAPS[0][3]), (SIDE_FLAPS[1][0], SIDE_FLAPS[1][3])]

# Museums whose own sticker art is shown on the front, tilted like loose stickers.
FRONT_ART = [('Zamek Królewski na Wawelu', -6), ('Muzeum Lotnictwa Polskiego', 4),
             ('Muzeum Inżynierii i Techniki', -4), ('Żywe Muzeum Obwarzanka', 6)]


def polygon(c, points, fill=None, stroke=None, width=.6, dash=None, scale=mm):
    path = c.beginPath()
    path.moveTo(points[0][0] * scale, points[0][1] * scale)
    for x, y in points[1:]:
        path.lineTo(x * scale, y * scale)
    path.close()
    c.saveState()
    if fill:
        c.setFillColor(fill)
    if stroke:
        c.setStrokeColor(stroke)
        c.setLineWidth(width)
    if dash:
        c.setDash(*dash)
    c.drawPath(path, fill=int(bool(fill)), stroke=int(bool(stroke)))
    c.restoreState()


def segment(c, a, b, color=MUTED, width=.6, dash=None, scale=mm):
    c.saveState()
    c.setStrokeColor(color)
    c.setLineWidth(width)
    if dash:
        c.setDash(*dash)
    c.line(a[0] * scale, a[1] * scale, b[0] * scale, b[1] * scale)
    c.restoreState()


def hatch(c, points, step=3, scale=mm):
    """Diagonal lines clipped to the area which receives glue."""
    c.saveState()
    clip = c.beginPath()
    clip.moveTo(points[0][0] * scale, points[0][1] * scale)
    for x, y in points[1:]:
        clip.lineTo(x * scale, y * scale)
    clip.close()
    c.clipPath(clip, stroke=0, fill=0)
    xs, ys = [p[0] for p in points], [p[1] for p in points]
    rise = max(ys) - min(ys)
    x = min(xs) - rise
    while x < max(xs):
        segment(c, (x, min(ys)), (x + rise, max(ys)), SAGE, .35, scale=scale)
        x += step
    c.restoreState()


def label_plate(c, kit, value, x, y, size, angle=0):
    """A short label kept readable on top of hatching."""
    half = c.stringWidth(value, 'BodyBold', size) / 2 + 1.5 * mm
    c.saveState()
    c.translate(x * mm, y * mm)
    c.rotate(angle)
    c.setFillColor(colors.white)
    c.rect(-half, -size * .55, 2 * half, size * 1.25, fill=1, stroke=0)
    kit.text(c, value, 0, -size * .25, size, 'BodyBold', SAGE, 'center')
    c.restoreState()


def front_art(c, kit, museums, atlases):
    by_name = {museum['name']: museum for museum in museums}
    card_w, card_h, art = 33, 35, 27
    for index, (name, angle) in enumerate(FRONT_ART):
        museum = by_name[name]
        c.saveState()
        c.translate((105 + (index - 1.5) * 37) * mm, (FOLD_FRONT + 48) * mm)
        c.rotate(angle)
        c.setFillColor(colors.white)
        c.setStrokeColor(RULE)
        c.setLineWidth(.8)
        c.roundRect(-card_w / 2 * mm, -card_h / 2 * mm, card_w * mm, card_h * mm, 3 * mm, stroke=1, fill=1)
        kit.sticker_art(c, atlases[museum['atlas']], museum['cell'], -art / 2 * mm, -art / 2 * mm,
                        art * mm, museum.get('atlasGrid', 4))
        c.restoreState()


def net(c, kit, museums, atlases, logo):
    polygon(c, FRONT_PANEL, fill=IVORY)
    polygon(c, CLOSING_FLAP, fill=IVORY)
    for flap in SIDE_FLAPS:
        hatch(c, flap)
        label_plate(c, kit, 'КЛЕЙ', sum(x for x, _ in flap) / 4, (FOLD_FRONT + FOLD_CLOSING) / 2, 12.5, 90)
    kit.text(c, 'Наклейки', 105 * mm, (TOP - 19) * mm, 30, 'Heading', align='center')
    kit.text(c, 'Музейный паспорт Кракова', 105 * mm, (TOP - 28) * mm, 12, 'Heading', align='center')
    front_art(c, kit, museums, atlases)
    kit.brand(c, logo, 105 * mm, (FOLD_FRONT + 11) * mm, size=13, bird_mm=9)
    glue = [(LEFT + 10, FOLD_CLOSING + 10), (LEFT + 10, FOLD_FRONT - 10),
            (RIGHT - 10, FOLD_FRONT - 10), (RIGHT - 10, FOLD_CLOSING + 10)]
    hatch(c, glue, step=7)
    middle = (FOLD_FRONT + FOLD_CLOSING) / 2
    label_plate(c, kit, 'ОБРАТНАЯ СТОРОНА', 105, middle + 5, 14)
    label_plate(c, kit, 'клей сюда в последнюю очередь, шаг 6', 105, middle - 5, 12.5)
    kit.text(c, 'Клапан: заправьте внутрь конверта', 105 * mm, (BOTTOM + 14) * mm, 12.5, color=MUTED, align='center')
    polygon(c, OUTLINE, stroke=INK, width=.8)
    for a, b in FOLDS:
        segment(c, a, b, MUTED, .8, (4, 3))


def net_page(c, kit, museums, atlases, logo, sheet, book, scale):
    w, h = A4
    kit.text(c, f'ЛИСТ {sheet} / КОНВЕРТ ДЛЯ КНИЖКИ {book}', 10 * mm, h - 11 * mm, 9, 'BodyBold', SAGE)
    kit.text(c, 'A4, с одной стороны, 100%. Сплошная линия: резать. Пунктир: сгибать.', 10 * mm, h - 16 * mm, 7.5, color=MUTED)
    x, y = w / mm - 10 - RULER, h / mm - 15
    segment(c, (x, y), (x + RULER, y), INK, .6)
    for end in (x, x + RULER):
        segment(c, (end, y - 1.5), (end, y + 1.5), INK, .6)
    kit.text(c, 'здесь ровно 50 мм', (x + RULER / 2) * mm, (y + 2.5) * mm, 8, color=MUTED, align='center')
    c.saveState()
    # Shrink around the middle of the net, not the page, so both nets stay clear of the header.
    centre = (BOTTOM + TOP) / 2 * mm
    c.translate(w / 2, centre)
    c.scale(scale, scale)
    c.translate(-w / 2, -centre)
    net(c, kit, museums, atlases, logo)
    c.restoreState()
    c.showPage()


# --- Assembly drawings: the same net coordinates at a small scale. -----------------

def folded_side(flap):
    axis = flap[0][0]
    return [(2 * axis - x, y) for x, y in flap]


def picture(c, step, unit):
    """Draw one state inside a 210 x 297 cell; `unit` is points per net millimetre."""
    def shape(points, fill=colors.white, dash=None, width=.8, stroke=INK):
        polygon(c, points, fill, stroke, width, dash, unit)

    def fold(a, b):
        segment(c, a, b, MUTED, .7, (2, 1.6), unit)

    def arrow(points, bend=0):
        (x1, y1), (x2, y2) = points
        dx, dy = x2 - x1, y2 - y1
        length = math.hypot(dx, dy)
        cx, cy = (x1 + x2) / 2 - dy / length * bend, (y1 + y2) / 2 + dx / length * bend
        c.saveState()
        c.setStrokeColor(SAGE)
        c.setFillColor(SAGE)
        c.setLineWidth(1.5)
        path = c.beginPath()
        path.moveTo(x1 * unit, y1 * unit)
        path.curveTo(cx * unit, cy * unit, cx * unit, cy * unit, x2 * unit, y2 * unit)
        c.drawPath(path, stroke=1, fill=0)
        angle = math.atan2(y2 - cy, x2 - cx)
        head = 11
        polygon(c, [(x2, y2)] + [(x2 - head * math.cos(angle + s), y2 - head * math.sin(angle + s)) for s in (-.5, .5)],
                fill=SAGE, scale=unit)
        c.restoreState()

    def art_marks(cy, flip=1):
        for i in range(4):
            x = 105 + (i - 1.5) * 37
            polygon(c, [(x - 14, cy - 14), (x - 14, cy + 14), (x + 14, cy + 14), (x + 14, cy - 14)],
                    colors.white, RULE, .7, scale=unit)
        segment(c, (75, cy + flip * 32), (135, cy + flip * 32), INK, 1.6, scale=unit)

    if step == 1:
        shape([(0, 0), (0, 297), (210, 297), (210, 0)])
        shape(FRONT_PANEL, IVORY, width=.5)
        art_marks(FOLD_FRONT + 48)
        shape(CLOSING_FLAP, IVORY, width=.5)
        shape(OUTLINE, None, width=.5)
        for x in (150, 200):
            segment(c, (x, 280), (x, 290), INK, .8, scale=unit)
        segment(c, (150, 285), (200, 285), INK, .8, scale=unit)
    elif step in (2, 3):
        # Both steps look at the printed side: first the cut line stands out, then the folds.
        shape(FRONT_PANEL, IVORY, width=.1, stroke=IVORY)
        shape(CLOSING_FLAP, IVORY, width=.1, stroke=IVORY)
        art_marks(FOLD_FRONT + 48)
        for flap in SIDE_FLAPS:
            hatch(c, flap, 5, unit)
        shape(OUTLINE, None, width=1.5 if step == 2 else .5)
        for a, b in FOLDS:
            if step == 2:
                fold(a, b)
            else:
                segment(c, a, b, SAGE, 2, (5, 2.5), unit)
    elif step == 4:
        shape(FRONT_PANEL)
        shape(BACK_PANEL)
        shape(CLOSING_FLAP)
        for flap in SIDE_FLAPS:
            shape(folded_side(flap))
            hatch(c, folded_side(flap), 5, unit)
        fold(*FOLDS[0])
        fold(*FOLDS[1])
        arrow([(5, 110), (52, 110)], 18)
        arrow([(205, 110), (158, 110)], -18)
    elif step == 5:
        folded_front = [(x, 2 * FOLD_FRONT - y) for x, y in FRONT_PANEL]
        shape(FRONT_PANEL, None, (2, 2), .5, MUTED)
        shape(BACK_PANEL)
        shape(CLOSING_FLAP)
        shape(folded_front, IVORY)
        art_marks(FOLD_FRONT - 48, -1)
        arrow([(105, TOP - 15), (105, FOLD_FRONT + 14)])
    else:
        shape([(0, 0), (0, 297), (210, 297), (210, 0)])
        for row in range(5):
            segment(c, (25, 262 - row * 14), (185 if row else 120, 262 - row * 14), RULE, 2, scale=unit)
        mouth = BOTTOM + HEIGHT
        shape([(LEFT, BOTTOM), (LEFT, mouth), (RIGHT, mouth), (RIGHT, BOTTOM)])
        shape([(x, mouth + FOLD_CLOSING - y) for x, y in CLOSING_FLAP])
        polygon(c, [(70, 116), (70, 150), (108, 150), (108, 116)], colors.white, SAGE, .9, scale=unit)
        shape([(LEFT, BOTTOM), (LEFT, BOTTOM + FRONT), (RIGHT, BOTTOM + FRONT), (RIGHT, BOTTOM)], IVORY)
        art_marks(BOTTOM + 48)
        arrow([(89, 200), (89, 172)])
        arrow([(142, 172), (142, 112)], -34)


STEPS = [
    ('Распечатайте', 'Бумага A4, одна сторона, масштаб 100%. Лист 1 для страниц\u00a0A4, лист 2 для книжки\u00a0A5. Проверьте линейкой отрезок 50 мм вверху листа.'),
    ('Вырежьте', 'Режьте по сплошной линии вокруг всей фигуры. Пунктир не\u00a0режьте: это\u00a0сгибы.'),
    ('Наметьте сгибы', 'Проведите по пунктиру вдоль линейки непишущей ручкой: так бумага согнётся\u00a0ровно.'),
    ('Загните бока', 'Переверните лист рисунком вниз. Согните боковые клапаны к середине. Сверху окажется штриховка, нанесите на неё клей.'),
    ('Сложите', 'Опустите верхнюю часть на боковые клапаны с клеем и прижмите. Край у большого клапана не склеивайте: там вход.'),
    ('Приклейте', 'Поверните клапаном вверх. Нанесите клей на обратную сторону и приклейте конверт в рамку на последней странице. Когда высохнет, вложите наклейки и заправьте клапан внутрь.'),
]


def assembly_page(c, kit):
    w, h = A4
    kit.text(c, 'ЛИСТ 3 / СБОРКА', 13 * mm, h - 12 * mm, 9, 'BodyBold', SAGE)
    kit.text(c, 'Как сделать конверт для наклеек', 13 * mm, h - 25 * mm, 21, 'Heading')
    kit.paragraph(c, 'Нужны ножницы, линейка и клей-карандаш или двусторонний скотч. Бумага обычная или чуть плотнее, 80-120 г/м². Самоклеящаяся не подойдёт.',
                  13 * mm, h - 34 * mm, w - 26 * mm, 9.5, 14)
    unit = .215 * mm
    for index, (title, body) in enumerate(STEPS):
        col, row = index % 2, index // 2
        x, top = (13 + col * 95) * mm, h - (48 + row * 71) * mm
        c.saveState()
        c.translate(x, top - 64 * mm)
        picture(c, index + 1, unit)
        c.restoreState()
        tx = x + 49 * mm
        kit.text(c, str(index + 1), tx, top - 7 * mm, 17, 'Heading', SAGE)
        kit.text(c, title, tx + 7 * mm, top - 7 * mm, 11.5, 'Heading')
        kit.paragraph(c, body, tx, top - 14 * mm, 40 * mm, 8.3, 11.6)
    y = kit.paragraph(c, 'Книжка A5 выходит, если буклет booklet-a3.pdf напечатать на бумаге A4 в масштабе 71%. Наклейки для неё тоже печатайте в масштабе 71%. Не уверены, какой лист нужен, измерьте рамку на последней странице: шириной 160\u00a0мм - лист\u00a01, около 110\u00a0мм - лист\u00a02.',
                      13 * mm, 33 * mm, w - 26 * mm, 9, 12.5)
    kit.paragraph(c, 'Если рамки на последней странице нет, у вас прежняя версия паспорта: приклейте конверт внизу\u00a0страницы.',
                  13 * mm, y - 1.5 * mm, w - 26 * mm, 9, 12.5)
    kit.text(c, 'metravel.by', 13 * mm, 9 * mm, 7, color=MUTED)
    c.showPage()


def last_page_slot(c, kit):
    """Reserve the finished envelope's place on the last A4 reading page."""
    x, y = LEFT * mm, BOTTOM * mm
    c.saveState()
    c.setStrokeColor(SAGE)
    c.setLineWidth(.6)
    c.setDash(3, 3)
    c.roundRect(x, y, WIDTH * mm, HEIGHT * mm, 2 * mm, stroke=1, fill=0)
    c.restoreState()
    middle = BOTTOM + HEIGHT / 2
    kit.text(c, 'Место для конверта с наклейками', 105 * mm, (middle + 6) * mm, 15, 'Heading', SAGE, 'center')
    kit.text(c, 'Распечатайте файл envelope-a4.pdf, сложите конверт', 105 * mm, (middle - 3) * mm, 9, color=MUTED, align='center')
    kit.text(c, 'и приклейте его сюда, клапаном вверх.', 105 * mm, (middle - 8) * mm, 9, color=MUTED, align='center')


def envelope(out, kit, museums, atlases, logo):
    missing = {name for name, _ in FRONT_ART} - {museum['name'] for museum in museums}
    if missing:
        raise ValueError(f'Envelope art must belong to this edition: {sorted(missing)}')
    xs, ys = zip(*OUTLINE)
    if min(xs) < PRINTER_MARGIN or max(xs) > 210 - PRINTER_MARGIN or min(ys) < PRINTER_MARGIN or max(ys) > 297 - 20:
        raise ValueError('The envelope net leaves the printable area of A4')
    c = canvas.Canvas(str(out), pagesize=A4, pageCompression=1, invariant=1, initialFontName='Body')
    c.setTitle('Музейный паспорт Кракова - конверт для наклеек - metravel.by')
    net_page(c, kit, museums, atlases, logo, 1, 'A4', 1)
    net_page(c, kit, museums, atlases, logo, 2, 'A5', A5_SCALE)
    assembly_page(c, kit)
    c.save()
    return 3
