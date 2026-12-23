import { parseBuildBoolean } from '@/utils/parseBuildBoolean'
import { isAiAssistantEnabled } from '@/utils/aiAssistantConfig'
import { isAiPicksEnabled } from '@/utils/aiPicksConfig'

it.each(['1', 'true', ' TRUE ', ' True '])('enables supported build-flag %s', value => {
  expect(parseBuildBoolean(value)).toBe(true)
})
it.each([undefined, null, '', '0', 'false', 'yes', 'on', '2', 'true-ish'])('rejects unsupported build-flag %s', value => {
  expect(parseBuildBoolean(value)).toBe(false)
})

it('reads each explicit compile-time env value at invocation instead of module load', () => {
  const oldAssistant = process.env.EXPO_PUBLIC_AI_ASSISTANT
  const oldPicks = process.env.EXPO_PUBLIC_AI_PICKS
  try {
    process.env.EXPO_PUBLIC_AI_ASSISTANT = 'true'
    process.env.EXPO_PUBLIC_AI_PICKS = '0'
    expect(isAiAssistantEnabled()).toBe(true)
    expect(isAiPicksEnabled()).toBe(false)
    process.env.EXPO_PUBLIC_AI_ASSISTANT = 'yes'
    process.env.EXPO_PUBLIC_AI_PICKS = ' 1 '
    expect(isAiAssistantEnabled()).toBe(false)
    expect(isAiPicksEnabled()).toBe(true)
  } finally {
    if (oldAssistant === undefined) delete process.env.EXPO_PUBLIC_AI_ASSISTANT
    else process.env.EXPO_PUBLIC_AI_ASSISTANT = oldAssistant
    if (oldPicks === undefined) delete process.env.EXPO_PUBLIC_AI_PICKS
    else process.env.EXPO_PUBLIC_AI_PICKS = oldPicks
  }
})
