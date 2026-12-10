const { readFileSync } = require('fs')
const path = require('path')

const repoRoot = process.cwd()
const readme = readFileSync(path.resolve(repoRoot, 'README.md'), 'utf8')
const pkg = JSON.parse(readFileSync(path.resolve(repoRoot, 'package.json'), 'utf8'))
const deps = { ...pkg.devDependencies, ...pkg.dependencies }

// Версия из package.json без префикса диапазона: "~58.0.21" → [58, 0, 21].
const parts = (name) => {
  const spec = deps[name]
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(String(spec || ''))
  if (!match) throw new Error(`package.json: нет точной версии ${name} (${spec})`)
  return match.slice(1).map(Number)
}
const major = (name) => String(parts(name)[0])
const minor = (name) => parts(name).slice(0, 2).join('.')

// Раздел «Стек» в README называет версии по памяти; после апгрейда SDK он
// отставал на релиз (Expo 57 / RN 0.86 при фактических 58 / 0.88).
describe('README stack versions', () => {
  it('matches the Expo, React and React Native versions in package.json', () => {
    expect(readme).toContain(`- Expo SDK ${major('expo')}, Expo Router ${major('expo-router')}`)
    expect(readme).toContain(
      `- React ${minor('react')}, React Native ${minor('react-native')}, React Native Web ${minor('react-native-web')}`,
    )
    expect(readme).toContain(`- TypeScript ${major('typescript')} в strict mode`)
  })
})
