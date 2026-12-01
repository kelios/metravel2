#!/usr/bin/env python3
"""Web brand icons and the default share cover, all from one crisp source.

Source: scripts/instagram/brand-bird.png (799x791 RGBA, the brand bird used on
Instagram slides). Before 01.12.2026 every web logo was an upscale of a 37x40
PNG, so the 512 px icon and the share card for pages without their own cover
looked blurry ("ugly big bird" in Telegram link previews).

Writes, keeping the existing public paths so no reference changes:
  assets/icons/logo_yellow_{60x60,512x512}.png   transparent
  assets/icons/logo_yellow_192x192.png   opaque, maskable-safe (manifest "any maskable")
  public/assets/icons/logo_yellow_{60x60,192x192,512x512}.png   same bytes
  public/apple-touch-icon.png, public/assets/icons/apple-touch-icon-180x180.png   opaque
  public/favicon-16x16.png, public/favicon-32x32.png, public/favicon.ico
  assets/icons/logo_yellow.ico, public/assets/icons/logo_yellow.ico
  public/og/default.png   1200x630 default og:image (utils/seo.ts DEFAULT_OG_IMAGE_PATH);
                          PNG on purpose: a flat card with text stays crisp lossless

Usage (macOS: the cover wordmark uses the system Avenir Next):
  python3 scripts/generate-web-brand-icons.py
"""

import os
import shutil
import sys

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, 'scripts', 'instagram', 'brand-bird.png')
FONT = '/System/Library/Fonts/Avenir Next.ttc'
CREAM = (251, 246, 238)
GLOW = (255, 227, 194)
INK = (47, 43, 40)
ORANGE = (224, 122, 31)


def path(*parts):
    return os.path.join(ROOT, *parts)


def maskable_scale(bird, margin=0.97):
    """Largest `fit` scale that keeps every visible pixel inside the maskable
    safe circle (radius 0.4 * side, W3C manifest spec), with a small margin."""
    alpha = bird.split()[3]
    cx, cy = bird.width / 2, bird.height / 2
    pixels = alpha.load()
    farthest = max(
        ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2) ** 0.5
        for y in range(bird.height)
        for x in range(bird.width)
        if pixels[x, y] > 16
    )
    return 0.4 * margin * max(bird.size) / farthest


def assert_inside_safe_circle(icon, background):
    size = icon.width
    centre = size / 2
    limit = 0.4 * size
    data = icon.convert('RGB').load()
    for y in range(size):
        for x in range(size):
            if sum(abs(a - b) for a, b in zip(data[x, y], background)) > 30:
                if ((x + 0.5 - centre) ** 2 + (y + 0.5 - centre) ** 2) ** 0.5 > limit:
                    sys.exit(f'maskable icon: pixel ({x}, {y}) outside the safe circle')


def fit(bird, size, scale, background=None):
    """Bird centred in a size x size square, its longer side = size * scale."""
    canvas = Image.new('RGBA', (size, size), background + (255,) if background else (0, 0, 0, 0))
    side = round(size * scale)
    ratio = side / max(bird.size)
    resized = bird.resize((max(1, round(bird.width * ratio)), max(1, round(bird.height * ratio))), Image.LANCZOS)
    canvas.alpha_composite(resized, ((size - resized.width) // 2, (size - resized.height) // 2))
    return canvas


def save_png(image, *targets):
    first = path(*targets[0])
    os.makedirs(os.path.dirname(first), exist_ok=True)
    image.save(first, optimize=True)
    for target in targets[1:]:
        shutil.copyfile(first, path(*target))


def cover(bird):
    width, height = 1200, 630
    glow = Image.new('L', (width, height), 0)
    ImageDraw.Draw(glow).ellipse((90, 60, 610, 580), fill=255)
    glow = glow.filter(ImageFilter.GaussianBlur(110))
    canvas = Image.composite(Image.new('RGB', (width, height), GLOW), Image.new('RGB', (width, height), CREAM), glow)
    canvas = canvas.convert('RGBA')
    bird_height = 340
    resized = bird.resize((round(bird.width * bird_height / bird.height), bird_height), Image.LANCZOS)
    bird_x = 110
    canvas.alpha_composite(resized, (bird_x, (height - bird_height) // 2))

    draw = ImageDraw.Draw(canvas)
    title_font = ImageFont.truetype(FONT, 112, index=0)  # Bold
    domain_font = ImageFont.truetype(FONT, 44, index=5)  # Medium
    title_box = draw.textbbox((0, 0), 'MeTravel', font=title_font)
    domain_box = draw.textbbox((0, 0), 'metravel.by', font=domain_font)
    gap = 26
    block = (title_box[3] - title_box[1]) + gap + (domain_box[3] - domain_box[1])
    text_x = bird_x + resized.width + 60
    text_y = (height - block) // 2
    if text_x + title_box[2] - title_box[0] > width - 60:
        sys.exit('cover: wordmark does not fit')
    draw.text((text_x, text_y - title_box[1]), 'MeTravel', font=title_font, fill=INK)
    draw.text(
        (text_x + 4, text_y + (title_box[3] - title_box[1]) + gap - domain_box[1]),
        'metravel.by',
        font=domain_font,
        fill=ORANGE,
    )
    target = path('public', 'og', 'default.png')
    canvas.convert('RGB').save(target, optimize=True)


def main():
    bird = Image.open(SOURCE).convert('RGBA')
    bird = bird.crop(bird.getbbox())

    for size in (60, 512):
        name = f'logo_yellow_{size}x{size}.png'
        save_png(fit(bird, size, 0.92), ('assets', 'icons', name), ('public', 'assets', 'icons', name))

    # public/manifest.json declares the 192 icon "any maskable": launchers crop it
    # to a circle of radius 0.4 * side, so the bird must sit inside that on an
    # opaque background.
    name = 'logo_yellow_192x192.png'
    maskable = fit(bird, 192, maskable_scale(bird), CREAM)
    assert_inside_safe_circle(maskable, CREAM)
    save_png(maskable, ('assets', 'icons', name), ('public', 'assets', 'icons', name))

    # iOS draws a transparent touch icon on black, so this one is opaque.
    save_png(
        fit(bird, 180, 0.78, CREAM),
        ('public', 'apple-touch-icon.png'),
        ('public', 'assets', 'icons', 'apple-touch-icon-180x180.png'),
    )

    save_png(fit(bird, 16, 1.0), ('public', 'favicon-16x16.png'))
    save_png(fit(bird, 32, 1.0), ('public', 'favicon-32x32.png'))
    ico = fit(bird, 64, 0.96)
    ico_sizes = [(16, 16), (32, 32), (48, 48), (64, 64)]
    ico.save(path('public', 'favicon.ico'), sizes=ico_sizes)
    for target in (('assets', 'icons', 'logo_yellow.ico'), ('public', 'assets', 'icons', 'logo_yellow.ico')):
        shutil.copyfile(path('public', 'favicon.ico'), path(*target))

    cover(bird)
    print('web brand icons and public/og/default.png written')


if __name__ == '__main__':
    main()
