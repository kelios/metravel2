import fs from 'node:fs'
import path from 'node:path'
import YAML from 'yaml'
import { buildQuestOfflineMapGpx } from '@/components/quests/questOfflineMapExport'

const root = path.resolve(__dirname, '../../e2e/maestro')
const marker = { text: '${SHEET_MARKER}' }
const position = { assertVisible: '11 точек на карте' }

it.each(['gpx', 'print'])('checks the %s sheet before dismissal and preserves map position on every return', (kind) => {
  const file = `quest-${kind}-cancel.yaml`
  const suite = JSON.parse(fs.readFileSync(path.join(root, 'suites.json'), 'utf8')).suites['quest-native-sheet-cancel']
  expect(suite.platforms).toEqual(expect.arrayContaining(['android', 'ios-simulator']))
  expect(suite.flows).toContain(file)

  const [header, body] = YAML.parseAllDocuments(fs.readFileSync(path.join(root, file), 'utf8'))
  const label = new RegExp(header.toJSON().env.SHEET_MARKER)
  if (kind === 'gpx') {
    const { filename } = buildQuestOfflineMapGpx({
      title: 'Квест по Кракову: Вавельский дракон',
      steps: [{ lat: 50.05, lng: 19.93 }], pointsOnly: true,
    })
    expect(filename.replace(/[.]gpx$/, '')).toMatch(label) // iOS hides the extension.
    expect('route.gpx').toMatch(label)
    expect('Скачать GPX с 11 точками квеста').not.toMatch(label)
  } else {
    expect('Выберите принтер').toMatch(label)
    expect('Параметры').toMatch(label)
    expect('Распечатать квест').not.toMatch(label)
    const cancel = new RegExp(header.toJSON().env.PRINT_CANCEL)
    expect('Отмена').toMatch(cancel)
    expect('Cancel').toMatch(cancel)
    expect('Печать').not.toMatch(cancel)
    expect('Print').not.toMatch(cancel)
  }

  const commands: unknown[] = body.toJSON()
  const starts = commands.flatMap((cmd, index) =>
    typeof cmd === 'object' && cmd && 'tapOn' in cmd && (cmd.tapOn as { id?: string })?.id === `quest-menu-${kind}`
      ? [index] : [])
  expect(starts).toHaveLength(3)
  const dismiss = [
    { runFlow: { when: { platform: 'Android' }, commands: ['back'] } },
    { runFlow: { when: { platform: 'iOS' }, commands: [kind === 'gpx'
      ? { swipe: { from: marker, direction: 'DOWN' } }
      : { tapOn: { text: '${PRINT_CANCEL}' } }] } },
  ]
  starts.forEach((start, index) => {
    const actions = index === 1 ? [
      { pressKey: 'home' },
      { launchApp: { stopApp: false } },
      'waitForAnimationToEnd',
      { runFlow: { when: { visible: marker }, commands: dismiss } },
    ] : dismiss
    const end = starts[index + 1] ? starts[index + 1] - 1 : commands.length
    expect(commands.slice(start + 1, end)).toEqual([
      { extendedWaitUntil: { visible: marker, timeout: expect.any(Number) } },
      ...actions,
      { extendedWaitUntil: { notVisible: marker, timeout: expect.any(Number) } },
      position,
    ])
  })
})
