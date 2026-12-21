import { transformSync } from '@babel/core'
import fs from 'node:fs'
import path from 'node:path'

import { hashTranslationKey } from '@/i18n/catalogCompiler'
import { ruResources } from '@/i18n/locales/ru'

it('компилирует все подписи общих механик для обоих веб-экранов', () => {
  const filename = path.resolve(process.cwd(), 'components/gameKit/gameText.ts')
  const result = transformSync(fs.readFileSync(filename, 'utf8'), {
    caller: { name: 'metro', platform: 'web' },
    filename,
  })
  const expected = Object.keys(ruResources.gameKitStatic)
    .map(key => `gameKitStatic:${key}`)
  expect(expected.length).toBeGreaterThan(0)
  expect(expected.filter(key => !result?.code?.includes(`h:${hashTranslationKey(key)}`))).toEqual([])
})
