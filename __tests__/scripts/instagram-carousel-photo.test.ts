// Фото-шаблон карусели (решение владельца 28.11.2026, аудит audit-2026-11, раздел 2, п. 4–5):
// стена текста — главный дефект ноябрьских постов, поэтому лимит слов роняет сборку, а не предупреждает.
// Без сети: фото-фикстура рисуется Pillow в тесте.
const fs = require('fs')
const path = require('path')
const { makeTempDir, removeDir, runCli } = require('./cli-test-utils')

const SCRIPT = path.join(__dirname, '../../scripts/instagram/make-carousel.py')
// Шрифты PT в make-carousel.py — системные шрифты macOS; лимиты проверяются до отрисовки и без них.
const hasFonts = fs.existsSync('/System/Library/Fonts/Supplemental/PTSerif.ttc')

describe('make-carousel: тип photo', () => {
  let root: string
  let image: string

  // Pillow вызывается тем же python3 и в том же режиме, что и сам скрипт: с `-I`
  // не виден пользовательский site-packages, где Pillow может стоять.
  beforeAll(() => {
    root = makeTempDir('ig-carousel-photo-')
    image = path.join(root, 'fixture.jpg')
    const draw = runCli('python3', ['-c',
      'import sys\nfrom PIL import Image\nImage.new("RGB", (1600, 2000), (90, 120, 150)).save(sys.argv[1], quality=80)', image])
    expect(draw.status).toBe(0)
  })
  afterAll(() => { if (root) removeDir(root) })

  // Без шрифтов и фото: маска обоих градиентов (E и photo) считается на чистом Pillow.
  it('маска градиента: прозрачно до start, smoothstep с усечением до alpha, ниже ровно', () => {
    const run = runCli('python3', ['-B', '-c', [
      'import sys, json',
      'sys.path.insert(0, sys.argv[1])',
      'from carousel_ef import smooth_mask',
      'def pixels(image): return [image.getpixel((x, y)) for y in range(image.height) for x in range(image.width)]',
      'full = smooth_mask((3, 8), 2, 4)',
      'print(json.dumps([full.mode, full.size, [full.getpixel((x, y)) for y in range(8) for x in (0, 2)],',
      '  pixels(smooth_mask((1, 8), 2, 4, 0.62)), pixels(smooth_mask((1, 3), -5, 1)), pixels(smooth_mask((1, 3), 9, 1))]))',
    ].join('\n'), path.dirname(SCRIPT)])
    expect(run.stderr).toBe('')
    const rows = [0, 0, 0, 39, 127, 215, 255, 255]
    expect(JSON.parse(run.stdout)).toEqual([
      'L', [3, 8], rows.flatMap((value) => [value, value]),
      [0, 0, 0, 24, 79, 133, 158, 158], [255, 255, 255], [0, 0, 0],
    ])
  })

  const build = (name: string, slides: Record<string, unknown>[]) => {
    const outDir = path.join(root, name, 'slides')
    const spec = path.join(root, `${name}.json`)
    fs.writeFileSync(spec, JSON.stringify({ out_dir: outDir, slides: slides.map((slide) => ({ image, ...slide })) }))
    const run = runCli('python3', [SCRIPT, spec])
    const written = fs.existsSync(outDir) ? fs.readdirSync(outDir) : []
    return { ...run, written }
  }

  it('падает на 13 словах в title и не пишет ни одного слайда', () => {
    const run = build('title-13', [
      { type: 'bare' },
      { type: 'photo', title: 'Один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать' },
    ])
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('в title 13 слов, максимум 12')
    expect(run.written).toEqual([])
  })

  it('падает, когда title и body вместе длиннее 25 слов (F2, канон §12)', () => {
    const run = build('total-26', [
      { type: 'photo', title: 'Раз два три четыре пять шесть семь восемь девять десять одиннадцать', body: 'Раз два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать' },
    ])
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('на слайде 26 слов, максимум 25')
  })

  it('падает на 16 словах в body; тире и время 10:20 считаются как в тексте слайда', () => {
    const run = build('body-16', [{
      type: 'photo',
      title: 'Зимой целься в приют, не в перевал',
      body: 'Первый автобус приходит в 10:20 — до заката успеешь только сюда и ещё обратно вниз к остановке',
    }])
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('в body 16 слов, максимум 15')
  })

  it('падает на неизвестной теме и на bare с текстом', () => {
    expect(build('theme', [{ type: 'photo', title: 'Коротко', theme: 'sepia' }]).stderr).toContain('theme «sepia» не поддерживается')
    expect(build('bare-text', [{ type: 'bare', title: 'Текст' }]).stderr).toContain('у bare нет текста')
  })

  ;(hasFonts ? it : it.skip)('текст выше нижней трети в пределах 8/15 слов роняет сборку до записи первого слайда', () => {
    const run = build('overflow', [
      { type: 'bare' },
      {
        type: 'photo',
        kicker: 'Польша',
        title: Array(8).fill('Достопримечательности').join(' '),
        body: Array(15).fill('высокогорные').join(' '),
      },
    ])
    expect(run.status).not.toBe(0)
    expect(run.stderr).toContain('текст поднимается выше нижней трети')
    expect(run.written).toEqual([])
  })

  ;(hasFonts ? it : it.skip)('собирает photo на пределе лимитов, bare и light в слайды 1080×1350', () => {
    const run = build('ok', [
      { type: 'photo', role: 'cover', kicker: 'Польша', title: 'Один два три четыре пять шесть семь восемь девять десять' },
      { type: 'photo', title: 'Зимой целься в приют, не в перевал', body: 'Первый автобус приходит в 10:20 — до заката успеешь только сюда' },
      { type: 'photo', theme: 'light', title: 'До башни дошли без снега' },
      { type: 'bare' },
    ])
    expect(run.stderr).toBe('')
    expect(run.status).toBe(0)
    expect(run.written.sort()).toEqual(['01.jpg', '02.jpg', '03.jpg', '04.jpg'])
    const size = runCli('python3', ['-c',
      'import sys\nfrom PIL import Image\nprint(sorted({Image.open(p).size for p in sys.argv[1:]}))',
      ...run.written.map((file: string) => path.join(root, 'ok', 'slides', file))])
    expect(size.stdout.trim()).toBe('[(1080, 1350)]')
  })
})
