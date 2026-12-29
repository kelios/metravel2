import path from 'path'
import { runCli } from './cli-test-utils'

// Движок черновиков статей — Python. Сеть, токен и время подменяются внутри
// процесса: проверяется, ЧТО движок отправил бы в прод, без единого запроса.
const runEngine = (directory: string, body: string) => {
  const file = path.resolve(directory, 'skills/metravel-travel-article/scripts/metravel_publish.py')
  const result = runCli('python3', ['-c', `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('engine', ${JSON.stringify(file)})
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
calls = []
${body}
print(json.dumps(calls, ensure_ascii=False))
`])
  expect(result.stderr).toBe('')
  expect(result.status).toBe(0)
  return JSON.parse(result.stdout.trim().split('\n').pop() as string)
}

describe.each(['.claude', '.agents'])('metravel_publish.py (%s)', (directory) => {
  it('upsert берёт year/month/created_at из date: и не пишет сентинел и month: []', () => {
    const calls = runEngine(directory, `
import tempfile, os
draft = os.path.join(tempfile.mkdtemp(), 'd.md')
open(draft, 'w').write('---\\ntitle: "Поход"\\ncountry: Польша\\ndate: 2025-05-30..2025-06-01\\n---\\n# Поход\\nКрючок.\\n---\\n## Фото\\n## Точки для карты\\n| Замок в Ойцове | 50.21, 19.82 |\\n')
m.req = lambda method, path, data=None: (calls.append(data), (200, '{"id": 7}'))[1]
m.upsert(draft)
`)
    // первый вызов может быть чтением справочника категорий — payload в последнем
    const payload = calls[calls.length - 1]
    expect(payload).toMatchObject({
      id: null, year: 2025, month: [5, 6], created_at: '2025-05-30T12:00:00Z',
      plus: null, minus: null, recommendation: null, youtube_link: null, publish: false, moderation: false,
    })
    expect(JSON.stringify(payload)).not.toContain('__draft_placeholder__')
    expect(payload.coordsMeTravel[0]).toMatchObject({ address: 'Замок в Ойцове', categories: [43] })
  })

  // Домен из списка запрета отклоняется без сети, поэтому проверка здесь настоящая (#5529).
  it('не отправляет статью с опасной ссылкой, пропускает уже стоявшую и не затирает чужую правку', () => {
    const file = path.resolve(directory, 'skills/metravel-travel-article/scripts/metravel_publish.py')
    const result = runCli('python3', ['-c', `
import importlib.util, json
spec = importlib.util.spec_from_file_location('engine', ${JSON.stringify(file)})
m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
sent = []
link = '<a href="https://www.rik.by/">x</a>'
state = {'edit': ''}
def transport(method, endpoint, body=None, content_type=None):
    sent.append(method)
    return 200, json.dumps({'id': 7, 'description': link + state['edit']})
m._authenticated = transport
try: m.req('PUT', '/travels/upsert/', {'id': None, 'description': link})
except SystemExit as stop: sent.append(stop.code)
m.req('PUT', '/travels/upsert/', {'id': 7, 'description': link + ' правка'})
m.subprocess.run = lambda *a, **k: (state.update(edit=' чужая правка'), type('Done', (), {'returncode': 0}))[1]
try: m.req('PUT', '/travels/upsert/', {'id': 7, 'description': link})
except SystemExit as stop: sent.append('её изменили (description)' in str(stop.code))
print(json.dumps(sent))
`])
    expect(result.stderr).toContain('ссылки не прошли проверку')
    expect(JSON.parse(result.stdout.trim())).toEqual([1, 'GET', 'GET', 'PUT', 'GET', 'GET', true])
  })

  it('upsert новой статьи без date: отказывает и ничего не отправляет', () => {
    const calls = runEngine(directory, `
import tempfile, os
draft = os.path.join(tempfile.mkdtemp(), 'd.md')
open(draft, 'w').write('---\\ntitle: "Поход"\\n---\\nТекст.\\n')
m.req = lambda method, path, data=None: (calls.append(data), (200, '{}'))[1]
calls.append(m.upsert(draft))
`)
    expect(calls).toEqual([null])
  })

  it('распознаёт плотину, аллею и ручей, а «Город» ставит только по отдельному слову', () => {
    const calls = runEngine(directory, `
m._ADDR_CATS = [('город', 184), ('аллея', 231)]
for name in ['Плотина Букувка', 'Аллея любви', 'Ручей', 'Дамба', 'У ручья', 'Город Минск',
             'Городище', 'Пригород', 'Непонятное место', 'Санкт-Галлен', 'Ручьево',
             'У плотины', 'У аллеи', 'У ручьёв']:
    calls.append(m.point_categories(name))
`)
    expect(calls).toEqual([[32], [231], [121], [32], [121], [184], [], [], [], [], [], [32], [231], [121]])
  })

  it('upsert отдельно читает категории статьи и явно заданные категории точки', () => {
    const calls = runEngine(directory, `
from pathlib import Path
from tempfile import TemporaryDirectory
def req(method, endpoint, data=None):
    calls.append([method, endpoint, data])
    if method == 'GET':
        return 200, json.dumps({'categoryTravelAddress': [{}, None,
                                                         {'id': 171, 'name': 'Деревня'},
                                                         {'id': 39, 'name': 'Достопримечательность'}]})
    return 200, '{"id": 7}'
m.req = req
with TemporaryDirectory() as folder:
    draft = Path(folder) / 'draft.md'
    draft.write_text('---\\ntitle: "Поход"\\ndate: 2025-05-30\\ncategories: [Поход] # поход\\n---\\nТекст.\\n---\\n## Точки для карты\\n| Папротки | 50.72, 15.95 | categories: [171] |\\n| Аллея любви | 50.73, 15.94 | categories: [39] |\\n| Плотина Букувка | 50.71, 15.96 | Остановка на осмотр |\\n')
    m.upsert(draft)
`)
    expect(calls).toHaveLength(2)
    expect(calls[0]).toEqual(['GET', '/getFiltersTravel/?lang=ru', null])
    expect(calls[1].slice(0, 2)).toEqual(['PUT', '/travels/upsert/'])
    expect(calls[1][2]).toMatchObject({
      categories: [2],
      description: '<p>Текст.</p>',
      coordsMeTravel: [
        { address: 'Папротки', categories: [171] },
        { address: 'Аллея любви', categories: [39] },
        { address: 'Плотина Букувка', categories: [32] },
      ],
    })
  })

  it('upsert перечисляет все неизвестные точки и выходит с отказом даже в dry-run', () => {
    const calls = runEngine(directory, `
from pathlib import Path
from tempfile import TemporaryDirectory
m._ADDR_CATS = []
m.req = lambda method, endpoint, data=None: (calls.append([method, endpoint]), (200, '{"id": 7}'))[1]
with TemporaryDirectory() as folder:
    draft = Path(folder) / 'draft.md'
    draft.write_text('---\\ntitle: "Поход"\\ndate: 2025-05-30\\n---\\nТекст.\\n---\\n## Фото\\n## Точки для карты\\n| Непонятное место | 50.72, 15.95 |\\n| Второй объект | 50.73, 15.94 |\\n| Плотина Букувка | 50.71, 15.96 |\\n')
    for flags in ([], ['--dry-run']):
        sys.argv = [m.__file__, 'upsert', str(draft), *flags]
        try:
            m.main()
        except SystemExit as error:
            calls.append(str(error.code))
`)
    expect(calls).toHaveLength(2)
    for (const error of calls) {
      expect(error).toContain('Непонятное место (50.72, 15.95)')
      expect(error).toContain('Второй объект (50.73, 15.94)')
      expect(error).not.toContain('Плотина Букувка')
      expect(error).toContain('categories: [ID]')
    }
  })

  it('upsert показывает все причины отказа при неизвестном ID или недоступном справочнике', () => {
    const calls = runEngine(directory, `
from pathlib import Path
from tempfile import TemporaryDirectory
def req(method, endpoint, data=None):
    if method != 'GET':
        calls.append([method, endpoint])
    if dictionary is None:
        raise RuntimeError('metravel-auth: request/network')
    return dictionary
m.req = req
with TemporaryDirectory() as folder:
    draft = Path(folder) / 'draft.md'
    draft.write_text('---\\ntitle: "Поход"\\ndate: 2025-05-30\\n---\\nТекст.\\n---\\n## Фото\\n## Точки для карты\\n| Папротки | 50.72, 15.95 | categories: [999] |\\n| Непонятное место | 50.73, 15.94 |\\n| Второй объект | 50.74, 15.93 | categories: [] |\\n')
    for dictionary in [(200, json.dumps({'categoryTravelAddress': [{'id': 171, 'name': 'Деревня'}]})), (503, ''), None]:
        m._ADDR_CATS = None
        try:
            m.upsert(draft)
        except ValueError as error:
            calls.append(str(error))
`)
    expect(calls).toHaveLength(3)
    expect(calls[0]).toContain('Папротки (50.72, 15.95) — в справочнике категорий точек нет ID [999]')
    for (const error of calls.slice(1)) {
      expect(error).toContain('Папротки (50.72, 15.95) — справочник категорий точек недоступен')
    }
    for (const error of calls) {
      expect(error).toContain('Непонятное место (50.73, 15.94) — не определена категория')
      expect(error).toContain('Второй объект (50.74, 15.93) — ожидается `categories: [ID]`')
    }
  })

  it('recat сохраняет выбранную категорию и дозаполняет только пустую', () => {
    const calls = runEngine(directory, `
m._ADDR_CATS = []
detail = {"id": 5, "name": "Статья", "coordsMeTravel": [
    {"id": 11, "lat": 50.2, "lng": 19.8, "address": "Аллея любви", "categories": [39]},
    {"id": 12, "lat": 50.3, "lng": 19.9, "address": "Плотина Букувка", "categories": []}]}
def req(method, endpoint, data=None):
    if method == 'GET': return 200, json.dumps(detail)
    calls.append(data['coordsMeTravel'])
    return 200, '{}'
m.req = req
m.recat(5)
`)
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject([{ id: 11, categories: [39] }, { id: 12, categories: [32] }])
  })

  it('recat и descimg останавливают запись до PUT и перезаливки фото', () => {
    const calls = runEngine(directory, `
m._ADDR_CATS = []
detail = {"id": 5, "name": "Статья", "description": "<h2>Папротки</h2><p>Текст.</p>",
  "travelAddress": [{"id": 11, "address": "Папротки", "travelImageThumbUrl": "https://metravel.by/address-image/11/p.webp"}],
  "coordsMeTravel": [
    {"id": 11, "lat": 50.2, "lng": 19.8, "address": "Папротки", "categories": []},
    {"id": 12, "lat": 50.3, "lng": 19.9, "address": "Второй объект", "categories": []}]}
def req(method, endpoint, data=None):
    if method == 'GET': return 200, json.dumps(detail)
    calls.append([method, endpoint])
    return 200, '{}'
m.req = req
m._desc_figure = lambda *args: calls.append('upload')
for command in ['recat', 'descimg']:
    sys.argv = [m.__file__, command, '5']
    try:
        m.main()
    except SystemExit as error:
        calls.append(str(error.code))
`)
    expect(calls).toHaveLength(2)
    for (const [index, command] of ['recat', 'descimg'].entries()) {
      expect(calls[index]).toContain(`ОТКАЗ ${command} 5`)
      expect(calls[index]).toContain('Папротки (50.2, 19.8)')
      expect(calls[index]).toContain('Второй объект (50.3, 19.9)')
      expect(calls[index]).toContain('categories: [ID]')
    }
  })

  it('descimg перезаливает фото точки в description, alt = имя точки, publish и month эхом', () => {
    const calls = runEngine(directory, `
detail = {"id": 5, "name": "Статья", "publish": True, "moderation": True, "year": 2024, "month": [7],
  "plus": "__draft_placeholder__", "youtube_link": None, "countries": [160], "categories": [2],
  "description": "<p>Крючок.</p><h2>Замок в Ойцове</h2><p>Текст.</p>",
  "coordsMeTravel": [{"id": 11, "lat": 50.2, "lng": 19.8, "address": "Замок в Ойцове", "categories": [43], "image": "https://metravel.by/address-image/11/conversions/p.webp"}],
  "travelAddress": [{"id": 11, "address": "Замок в Ойцове", "travelImageThumbUrl": "https://metravel.by/address-image/11/conversions/p.webp"}]}
def req(method, path, data=None):
    if method == "GET": return 200, json.dumps(detail)
    calls.append({"put": data}); return 200, "{}"
m.req = req
m._fetch_as_jpeg = lambda url: (calls.append({"fetch": url}), ("/tmp/x.jpg", (1200, 900)))[1]
m.upload_image = lambda file, collection, id_: (calls.append({"upload": [collection, id_]}), ("200", "http://metravel.by/travel-description-image/new.jpg.webp"))[1]
m.desc_images(5)
`)
    expect(calls.slice(0, 2)).toEqual([
      { fetch: 'https://metravel.by/address-image/11/conversions/p.webp' },
      { upload: ['description', 5] },
    ])
    const payload = calls[2].put
    expect(payload.description).toContain('<h2>Замок в Ойцове</h2><p><img src="https://metravel.by/travel-description-image/new.jpg.webp" width="1200" height="900" alt="Замок в Ойцове" /></p>')
    expect(payload.description).not.toContain('address-image')
    expect(payload).toMatchObject({ publish: true, moderation: true, month: [7], plus: null, youtube_link: null })
    expect(payload.coordsMeTravel[0]).toMatchObject({ id: 11, categories: [43] })
  })

  it('заливки идут с паузой не меньше max(длительность запроса, 10 с)', () => {
    const calls = runEngine(directory, `
from pathlib import Path
from tempfile import TemporaryDirectory
clock = [100.0]
m.time.time = lambda: clock[0]
m.time.sleep = lambda s: (calls.append(round(s, 3)), clock.__setitem__(0, clock[0] + s))
m._resize = lambda src: m.__file__
def post(method, endpoint, body, content_type):
    clock[0] += 3.0 if len(calls) == 0 else 14.0
    return 200, '{"url": "https://metravel.by/x.webp"}'
m._authenticated = post
with TemporaryDirectory() as folder:
    m.UPLOAD_PACE_FILE = str(Path(folder) / 'pace')
    for _ in range(3): m.upload_image("x.jpg", "gallery", 1)
`)
    expect(calls).toEqual([10, 14])
  })
})
