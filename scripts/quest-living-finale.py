#!/usr/bin/env python3
"""Живой финал квеста: сборка ролика из рисованных поз одной сцены.

    python3 scripts/quest-living-finale.py test   <папка сцены> 2.6 7.8 14   # лист кадров
    python3 scripts/quest-living-finale.py render <папка сцены>              # finale.mp4 + poster.jpg

В папке сцены лежат scene.json и PNG-позы: один и тот же кадр с неподвижной камерой,
в котором меняются только герои. Между позами движение считает оптический поток.
Нужны macOS (шрифт Georgia), node, ffmpeg (путь — FFMPEG_PATH) и пакеты numpy, pillow,
opencv-python-headless. Готовый ролик проверяет quest-finale-video-profile.js. Сеть и платные сервисы не нужны.

scene.json (координаты в пикселях исходного PNG, время в секундах):
  duration  длина ролика, не больше 30
  poster    секунда, с которой берётся постер (без титров)
  zones     [[x0,y0,x1,y1]] где герои меняются; вне зон кадр берётся из первой позы
  poses     [[начало, длительность перехода, "имя PNG"]], первая задаёт фон
  shots     [[от, до, [cx,cy,ширина], [cx,cy,ширина]]] планы камеры
  texts     [[от, до, "кто", "реплика"]] титры, перенос строки — \\n
  fx        rain, lamps, trail, glow, steam, sparks — необязательные эффекты
"""
import json
import math
import os
import subprocess
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

FPS = 25
OUT_W, OUT_H = 1280, 720
FFMPEG = os.environ.get('FFMPEG_PATH') or 'ffmpeg'
PROFILE = Path(__file__).with_name('quest-finale-video-profile.js')  # единственный источник пределов
MIN_TEXT_SECONDS = 2
FONT = '/System/Library/Fonts/Supplemental/Georgia'
SPARK = np.array([120, 215, 255], np.float32)


def profile(expression):
    """Пределы и параметры кодирования берутся из общего профиля финальных видео."""
    module = json.dumps(str(PROFILE.resolve()))
    return json.loads(subprocess.check_output(['node', '-p', f'JSON.stringify(require({module}).{expression})']))


def check_scene(cfg):
    problems = []
    limits = profile('LIMITS')
    if not 0 < cfg['duration'] <= limits['maxDurationSeconds']:
        problems.append(f"duration {cfg['duration']} вне предела {limits['maxDurationSeconds']} с")
    if not 0 <= cfg['poster'] < cfg['duration']:
        problems.append(f"poster {cfg['poster']} вне ролика")
    for start, end, who, text in cfg['texts']:
        if end - start < MIN_TEXT_SECONDS:
            problems.append(f'титр «{text}» виден меньше {MIN_TEXT_SECONDS} с')
        if start < 0 or end > cfg['duration']:
            problems.append(f'титр «{text}» выходит за границы ролика')
        if not who:
            problems.append(f'титр «{text}» без имени говорящего')
    edge = 0
    for start, end, *_ in cfg['shots']:
        if abs(start - edge) > 1e-6:
            problems.append(f'разрыв планов камеры на {edge} с')
        edge = end
    if edge < cfg['duration']:
        problems.append('планы камеры короче ролика')
    if problems:
        raise SystemExit('quest-living-finale: ' + '; '.join(problems))


def smooth(u):
    return u * u * (3 - 2 * u)


class Scene:
    def __init__(self, folder):
        self.folder = Path(folder)
        self.cfg = json.loads((self.folder / 'scene.json').read_text(encoding='utf-8'))
        check_scene(self.cfg)
        self.duration = self.cfg['duration']
        self.fx = self.cfg.get('fx', {})
        self.first = self.cfg['poses'][0][2]
        base = self._load(self.first)
        self.h, self.w = base.shape[:2]
        for *_, wide_from, wide_to in self.cfg['shots']:
            if max(wide_from[2], wide_to[2]) > min(self.w, self.h * OUT_W / OUT_H):
                raise SystemExit('quest-living-finale: план камеры шире исходного кадра')
        self.poses = {self.first: base}
        for name in {p[2] for p in self.cfg['poses']} - {self.first}:
            self.poses[name] = self._lock(base, self._load(name))
        self.gray = {k: cv2.cvtColor(v.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY) for k, v in self.poses.items()}
        self.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        self.flows, self.cache = {}, {}
        self.yy, self.xx = np.mgrid[0:self.h, 0:self.w].astype(np.float32)
        rng = np.random.default_rng(4)
        self.drops = np.stack([rng.uniform(-.05, 1.05, 420), rng.uniform(0, 1, 420), rng.uniform(.5, 1, 420)], 1)
        self.motes = [(rng.uniform(0, 1), rng.uniform(0, 6.28), rng.uniform(.6, 1.2), i % 2) for i in range(26)]
        self.font = ImageFont.truetype(f'{FONT}.ttf', 48)
        self.font_who = ImageFont.truetype(f'{FONT} Italic.ttf', 32)
        for *_, who, text in self.cfg['texts']:
            if self._caption_width(who, text) + 72 > OUT_W:
                raise SystemExit(f'quest-living-finale: титр «{text}» не помещается, нужен перенос строки')

    def _load(self, name):
        image = cv2.imread(str(self.folder / f'{name}.png'))
        if image is None:
            raise SystemExit(f'quest-living-finale: нет кадра {name}.png')
        return image.astype(np.float32)

    def _caption_width(self, who, text):
        return max(self.font_who.getlength(who), *(self.font.getlength(line) for line in text.split('\n')))

    def _lock(self, base, image):
        """Фон вне зон героев берётся из первой позы, иначе он дрожит на переходах."""
        if image.shape != base.shape:
            raise SystemExit(f'quest-living-finale: позы разного размера: {image.shape[:2]} и {base.shape[:2]}')
        delta = np.abs(cv2.GaussianBlur(base, (0, 0), 4) - cv2.GaussianBlur(image, (0, 0), 4)).max(2)
        zone = np.zeros(delta.shape, np.uint8)
        for x0, y0, x1, y1 in self.cfg['zones']:
            zone[y0:y1, x0:x1] = 1
        mask = (delta > self.cfg.get('threshold', 16)).astype(np.uint8) & zone
        mask = cv2.dilate(cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((25, 25))), np.ones((15, 15)))
        mask = cv2.GaussianBlur(mask.astype(np.float32), (0, 0), 5)[..., None]
        return base * (1 - mask) + image * mask

    def _flow(self, a, b):
        if (a, b) not in self.flows:
            self.flows[a, b] = cv2.GaussianBlur(self.dis.calc(self.gray[a], self.gray[b], None), (0, 0), 3)
        return self.flows[a, b]

    def _warp(self, image, flow, t):
        return cv2.remap(image, self.xx - flow[..., 0] * t, self.yy - flow[..., 1] * t, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

    def _between(self, a, b, t):
        key = (a, b, round(t, 3))
        if key not in self.cache:
            u = smooth(t)
            w = float(np.clip((u - .3) / .4, 0, 1))
            self.cache[key] = self._warp(self.poses[a], self._flow(a, b), u) * (1 - w) + self._warp(self.poses[b], self._flow(b, a), 1 - u) * w
            if len(self.cache) > 40:
                self.cache.pop(next(iter(self.cache)))
        return self.cache[key]

    def pose_at(self, t):
        current = self.first
        for start, length, name in self.cfg['poses'][1:]:
            if t < start:
                break
            if t < start + length and name != current:
                return self._between(current, name, (t - start) / length)
            current = name
        return self.poses[current]

    def _soft(self, points, radius, blur):
        small = np.zeros((self.h // 4, self.w // 4), np.float32)
        for x, y, value in points:
            cv2.circle(small, (int(x) // 4, int(y) // 4), max(1, int(radius) // 4), float(value), -1)
        return cv2.resize(cv2.GaussianBlur(small, (0, 0), blur), (self.w, self.h))[..., None]

    def _dots(self, points):
        layer = np.zeros((self.h, self.w, 3), np.float32)
        for x, y, alpha in points:
            cv2.circle(layer, (int(x), int(y)), 3, tuple(float(c) for c in SPARK * alpha), -1, cv2.LINE_AA)
        return cv2.GaussianBlur(layer, (0, 0), 9) * 4 + cv2.GaussianBlur(layer, (0, 0), 1.2) * 1.3

    def _effects(self, image, t):
        fx = self.fx
        if fx.get('lamps'):
            points = [(x, y, 1 + .35 * math.sin(t * 3.1 + j * 1.7) + .15 * math.sin(t * 8 + j)) for j, (x, y) in enumerate(fx['lamps'])]
            image = image + self._soft(points, 64, 16) * np.array([20, 70, 120], np.float32)
        for x, y, radius, start, end in fx.get('glow', []):
            if start < t < end:
                alpha = math.sin((t - start) / (end - start) * math.pi) * .33
                mask = self._soft([(x, y, 1)], radius, 14)
                image = image * (1 + mask * alpha) + mask * alpha * np.array([10, 40, 70], np.float32)
        for x, y, height, start, end in fx.get('steam', []):
            if start < t < end:
                fade = min(1, (t - start) / .6, (end - t) / .8)
                layer = np.zeros((self.h, self.w), np.float32)
                for q in range(9):
                    u = (t * .22 + q / 9) % 1
                    cv2.circle(layer, (int(x + 22 * math.sin(u * 7 + q)), int(y - height * u)), int(8 + 26 * u), fade * .17 * math.sin(u * math.pi), -1)
                image = image + cv2.GaussianBlur(layer, (0, 0), 13)[..., None] * 255
        for x, y, dx, dy, start, end in fx.get('trail', []):
            if start < t < end:
                points = []
                for phase, wave, speed, side in self.motes:
                    u = (t - start) * .3 * speed - phase
                    if u < 0 or (t > end - 2 and u % 1 < .2):
                        continue
                    u %= 1
                    points.append((x + (1 if side else -1) * u * dx, y - dy * math.sin(u * 3.1) + 18 * math.sin(u * 14 + wave) + 60 * u, math.sin(u * math.pi)))
                image = image + self._dots(points)
        for x, y, radius, start, end in fx.get('sparks', []):
            if start < t < end:
                fade = min(1, (t - start) / .4, (end - t) / .6)
                points = []
                for phase, angle, speed, _ in self.motes:
                    u = ((t - start) * .45 * speed + phase) % 1
                    points.append((x + radius * u * math.cos(angle), y + radius * u * math.sin(angle) * .8, fade * math.sin(u * math.pi)))
                image = image + self._dots(points)
        return image

    def _camera(self, image, t):
        for start, end, a, b in self.cfg['shots']:
            if start <= t < end or end >= self.duration and t >= start:
                u = smooth(min(1, (t - start) / (end - start)))
                cx, cy, width = (a[j] + (b[j] - a[j]) * u for j in range(3))
                break
        height = width * OUT_H / OUT_W
        x0 = min(max(cx - width / 2, 0), self.w - width)
        y0 = min(max(cy - height / 2, 0), self.h - height)
        scale = OUT_W / width
        return cv2.warpAffine(image, np.float32([[scale, 0, -x0 * scale], [0, scale, -y0 * scale]]), (OUT_W, OUT_H), flags=cv2.INTER_CUBIC)

    def _rain(self, image, t):
        layer = np.zeros((OUT_H, OUT_W), np.float32)
        for x, y, depth in self.drops:
            py = ((y + t * depth * 1.7) % 1.1 - .05) * OUT_H
            px = x * OUT_W - py * .06
            length = 22 * depth
            cv2.line(layer, (int(px), int(py)), (int(px - length * .06), int(py + length)), float(.34 * depth), 1, cv2.LINE_AA)
        return image + layer[..., None] * float(np.clip((t - .4) / 2, 0, 1)) * np.array([235, 215, 200], np.float32)

    def _caption(self, picture, t):
        for start, end, who, text in self.cfg['texts']:
            if not start <= t < end:
                continue
            alpha = min(1, (t - start) / .2, (end - t) / .2)
            overlay = Image.new('RGBA', picture.size, (0, 0, 0, 0))
            draw = ImageDraw.Draw(overlay)
            lines = text.split('\n')
            width = self._caption_width(who, text)
            top = OUT_H - 76 - 58 * len(lines)
            draw.rounded_rectangle((OUT_W / 2 - width / 2 - 36, top, OUT_W / 2 + width / 2 + 36, OUT_H - 14), 22, fill=(22, 18, 34, int(190 * alpha)))
            draw.text((OUT_W / 2, top + 28), who, font=self.font_who, anchor='mm', fill=(255, 205, 130, int(255 * alpha)))
            for j, line in enumerate(lines):
                draw.text((OUT_W / 2, top + 76 + 58 * j), line, font=self.font, anchor='mm', fill=(255, 248, 235, int(255 * alpha)))
            picture = Image.alpha_composite(picture, overlay)
        return picture

    def frame(self, t, captions=True):
        image = self._camera(self._effects(self.pose_at(t), t), t)
        if self.fx.get('rain'):
            image = self._rain(image, t)
        picture = Image.fromarray(cv2.cvtColor(image.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2RGB)).convert('RGBA')
        if captions:
            picture = self._caption(picture, t)
        fade = min(1, t / .6, (self.duration - t) / .6 + .02)
        return (np.asarray(picture.convert('RGB')).astype(np.float32) * fade).clip(0, 255).astype(np.uint8)

    def render(self):
        target = self.folder / 'finale.mp4'
        draft = self.folder / 'finale.draft.mp4'  # оборванная сборка не должна выглядеть готовым роликом
        encoder = subprocess.Popen(
            [FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{OUT_W}x{OUT_H}', '-r', str(FPS), '-i', '-',
             *profile('videoEncodeArgs()'), str(draft)],
            stdin=subprocess.PIPE)
        for i in range(int(self.duration * FPS)):
            encoder.stdin.write(self.frame(i / FPS).tobytes())
        encoder.stdin.close()
        if encoder.wait() != 0:
            raise SystemExit('quest-living-finale: ffmpeg завершился с ошибкой')
        if subprocess.run(['node', str(PROFILE), str(draft)]).returncode != 0:
            raise SystemExit(f'quest-living-finale: ролик вне профиля бэкенда, {target.name} не обновлён')
        size = draft.stat().st_size
        draft.replace(target)
        Image.fromarray(self.frame(self.cfg['poster'], captions=False)).save(self.folder / 'poster.jpg', quality=90)
        print(f'{target}: {self.duration} с, {size / 1048576:.2f} МБ')

    def sheet(self, seconds):
        cells = [cv2.resize(self.frame(s), (640, 360)) for s in seconds]
        while len(cells) % 3:
            cells.append(np.zeros_like(cells[0]))
        rows = [np.hstack(cells[i:i + 3]) for i in range(0, len(cells), 3)]
        Image.fromarray(np.vstack(rows)).save(self.folder / 'sheet.png')
        print(self.folder / 'sheet.png')


def main(argv):
    if len(argv) >= 3 and argv[0] == 'test':
        Scene(argv[1]).sheet([float(x) for x in argv[2:]])
    elif len(argv) == 2 and argv[0] == 'render':
        Scene(argv[1]).render()
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    main(sys.argv[1:])
