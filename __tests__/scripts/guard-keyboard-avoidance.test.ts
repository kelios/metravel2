import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { makeTempDir, runNodeCli } from './cli-test-utils'

const { collectViolations, findViolationsInSource } = require('../../scripts/guard-keyboard-avoidance')
const pkg = require('../../package.json')

const FORM = 'components/forms/Form.tsx'

describe('guard-keyboard-avoidance', () => {
  it.each([
    ['a raw KeyboardAvoidingView', "import { KeyboardAvoidingView } from 'react-native'", 'KeyboardAvoidingContainer'],
    ['the iOS-only ScrollView inset', 'const a = <ScrollView automaticallyAdjustKeyboardInsets />', 'KeyboardFormScrollView'],
    ['an own keyboard listener', "Keyboard.addListener('keyboardDidShow', noop)", 'nativeKeyboardFrame'],
    ['an own reading of the keyboard', 'const a = RN.Keyboard.metrics()', 'nativeKeyboardFrame'],
    ['the container in a page sheet',
      "const a = <Modal presentationStyle={ios ? 'pageSheet' : 'fullScreen'}><View><KeyboardAvoidingContainer /></View></Modal>",
      'NativeModalFormShell'],
  ])('rejects %s', (_name, source, advice) => {
    const violations = findViolationsInSource(source, FORM)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toContain(`${FORM}:1`)
    expect(violations[0]).toContain(advice)
  })

  it.each([
    ['the shared container in a full-screen window',
      '<Modal presentationStyle="overFullScreen"><KeyboardAvoidingContainer /></Modal>', FORM],
    ['dismissing the keyboard', 'Keyboard.dismiss()', FORM],
    ['a comment about the old component', '// KeyboardAvoidingView was here', FORM],
    ['the owner of the keyboard event', "Keyboard.addListener('keyboardDidShow', noop)", 'hooks/nativeKeyboardFrame.native.ts'],
  ])('allows %s', (_name, source, file) => {
    expect(findViolationsInSource(source, file)).toEqual([])
  })

  it('finds an optional call in a file with no other keyboard word', () => {
    const root = makeTempDir('keyboard-guard-')
    try {
      mkdirSync(path.join(root, 'components'))
      writeFileSync(path.join(root, 'components/Form.tsx'), 'export const top = () => Keyboard?.metrics()')
      expect(collectViolations(root)).toHaveLength(1)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('runs in lint and passes on the repository', () => {
    expect(pkg.scripts['guard:keyboard-avoidance']).toBe('node scripts/guard-keyboard-avoidance.js')
    expect(pkg.scripts.lint).toContain('npm run guard:keyboard-avoidance')
    const result = runNodeCli(['scripts/guard-keyboard-avoidance.js'])
    expect(result.status).toBe(0)
  })
})
