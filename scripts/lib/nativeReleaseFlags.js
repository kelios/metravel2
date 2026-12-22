'use strict'

// AI-флаги релизных нативных сборок (#5239, PROD-FLAG-PER-MACHINE-ENV-001).
//
// Expo CLI при `export:embed` дочитывает `.env` чекаута для каждого ключа, которого
// нет в окружении, и вшивает `EXPO_PUBLIC_*` в бандл. Так AAB 1.0.7 (28) получил
// `EXPO_PUBLIC_AI_PICKS=1` и `EXPO_PUBLIC_AI_ASSISTANT=1` с машины разработчика, а
// службы `/ai/*` на проде нет: приложение получало 404.
//
// Состав релиза решает эта таблица, а не env-файл машины. Включение AI в
// приложениях — карточка #2888: меняется значение здесь, тем же коммитом. Обхода
// через переменную окружения нет намеренно.

const fs = require('fs')

const NATIVE_RELEASE_AI_FLAGS = Object.freeze({
  EXPO_PUBLIC_AI_PICKS: '',
  EXPO_PUBLIC_AI_PICKS_URL: '',
  EXPO_PUBLIC_AI_SIMILAR_SOURCE: '',
  EXPO_PUBLIC_AI_ASSISTANT: '',
  EXPO_PUBLIC_AI_ASSISTANT_PROVIDER: '',
  EXPO_PUBLIC_AI_ASSISTANT_URL: '',
})

// Модули, которые Metro оставляет в графе только при включённом флаге (#2738).
const FLAG_ONLY_MODULES = Object.freeze({
  EXPO_PUBLIC_AI_PICKS: 'components/aiPicks/RouteNearSuggestionsRuntime.tsx',
  EXPO_PUBLIC_AI_ASSISTANT: 'components/screens/assistant/AssistantScreen.tsx',
})

const clean = (value) => String(value ?? '').trim()

/** Имена AI-ключей, значение которых расходится с решением для релиза. */
function findUndeclaredAiFlags(environment) {
  return Object.keys(environment)
    .filter((key) => key.startsWith('EXPO_PUBLIC_AI_'))
    .filter((key) => clean(environment[key]) !== clean(NATIVE_RELEASE_AI_FLAGS[key]))
    .sort()
}

function assertNativeReleaseAiFlags(environment, source) {
  const undeclared = findUndeclaredAiFlags(environment)
  if (undeclared.length === 0) return
  throw new Error(
    `${source}: release build received AI flags that are not approved for native apps: ` +
      `${undeclared.join(', ')}. Remove them from the build environment (local .env, ` +
      '.env.prod, shell or EAS variables). Enabling AI in the apps is task #2888: change ' +
      'NATIVE_RELEASE_AI_FLAGS in scripts/lib/nativeReleaseFlags.js.',
  )
}

/** `expo export:embed --dev false` — так JS-бандл релиза собирают Gradle, Xcode и EAS. */
function isNativeReleaseBundleCommand(argv) {
  if (!argv.includes('export:embed')) return false
  const inline = argv.find((arg) => arg.startsWith('--dev='))
  const dev = inline ? inline.slice('--dev='.length) : argv[argv.indexOf('--dev') + 1]
  return (Boolean(inline) || argv.includes('--dev')) && dev === 'false'
}

function collectSourceMapSources(map) {
  if (Array.isArray(map.sections)) {
    return map.sections.flatMap((section) => collectSourceMapSources(section.map))
  }
  return map.sources || []
}

/** Проверка готового бандла: модулей выключенных AI-фич в нём быть не должно. */
function assertBundleWithoutDisabledAi(sourceMapPath) {
  if (!fs.existsSync(sourceMapPath)) {
    throw new Error(`JS bundle source map is missing: ${sourceMapPath}`)
  }
  const sources = collectSourceMapSources(JSON.parse(fs.readFileSync(sourceMapPath, 'utf8')))
  if (sources.length === 0) throw new Error(`JS bundle source map has no sources: ${sourceMapPath}`)
  const leaked = Object.entries(FLAG_ONLY_MODULES)
    .filter(([flag]) => !clean(NATIVE_RELEASE_AI_FLAGS[flag]))
    .filter(([, modulePath]) => sources.some((source) => source.endsWith(modulePath)))
    .map(([flag, modulePath]) => `${flag} (${modulePath})`)
  if (leaked.length > 0) {
    throw new Error(`release JS bundle was built with AI flags enabled: ${leaked.join(', ')}`)
  }
}

module.exports = {
  FLAG_ONLY_MODULES,
  NATIVE_RELEASE_AI_FLAGS,
  assertBundleWithoutDisabledAi,
  assertNativeReleaseAiFlags,
  findUndeclaredAiFlags,
  isNativeReleaseBundleCommand,
}
