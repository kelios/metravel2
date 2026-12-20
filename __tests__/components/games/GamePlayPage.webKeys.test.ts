import { transformFileSync } from '@babel/core'
import { resolve } from 'node:path'

it('keeps React step keys as unique strings after the web i18n transform (#4413)', () => {
  const component = resolve(process.cwd(), 'components/games/GamePlayPage.tsx')
  const compiled = transformFileSync(component, {
    caller: { name: 'metro', platform: 'web', isDev: true },
  })?.code ?? ''

  // The actual web Babel configuration turns labelKey into an object. React
  // must use the unrelated plain id instead of stringifying that object.
  const table = compiled.match(/const HOW_IT_GOES=(.*?);function GameHowItGoes/)?.[1] ?? ''
  const ids = [...table.matchAll(/\bid:['"]([a-z]+)['"]/g)].map(([, id]) => id)
  expect(ids).toEqual(['mode', 'answer', 'score', 'card', 'skip', 'finale'])
  expect(new Set(ids).size).toBe(ids.length)
  expect(table.match(/labelKey:\{h:/g)).toHaveLength(ids.length)
  const steps = compiled.match(/function GameHowItGoes.*?const styles=/)?.[0] ?? ''
  expect(steps).toMatch(/\]\},step\.id\)/)
  expect(steps).toMatch(/t\(step\.labelKey\)/)
})
