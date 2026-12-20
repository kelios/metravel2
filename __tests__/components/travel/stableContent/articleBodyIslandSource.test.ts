import fs from 'node:fs'
import path from 'node:path'

import {
  articleBodyIslandKey,
  resolveArticleBodyIsland,
} from '@/components/travel/stableContent/articleBodyIslandSource'

const ROOT = path.resolve(__dirname, '../../../..')
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8')

describe('#4418: the client takes the server-rendered article body island', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('keys an article body by its content', () => {
    expect(articleBodyIslandKey('<p>A</p>')).toBe(articleBodyIslandKey('<p>A</p>'))
    expect(articleBodyIslandKey('<p>A</p>')).not.toBe(articleBodyIslandKey('<p>B</p>'))
    expect(articleBodyIslandKey('')).toMatch(/^0-/)
  })

  it('returns the markup the document already holds for the same article', () => {
    const key = articleBodyIslandKey('<p>A</p>')
    document.body.innerHTML = `<div data-ssr-html-island="description" data-ssr-html-island-source="${key}">`
      + '<p class="rich-image-frame">Server</p></div>'
    expect(resolveArticleBodyIsland('<p>A</p>', null, key)).toBe('<p class="rich-image-frame">Server</p>')
  })

  it('does not take the island of another article and has none after client navigation', () => {
    document.body.innerHTML = `<div data-ssr-html-island="description" data-ssr-html-island-source="${articleBodyIslandKey('<p>A</p>')}">`
      + '<p>A</p></div>'
    expect(resolveArticleBodyIsland('<p>B</p>', null, articleBodyIslandKey('<p>B</p>'))).toBeNull()
    document.body.innerHTML = ''
    expect(resolveArticleBodyIsland('<p>A</p>', null, articleBodyIslandKey('<p>A</p>'))).toBeNull()
  })

  // Сборка клиента сворачивает `if (process.env.EXPO_SERVER)` до сбора зависимостей:
  // структура статьи доступна стартовому пути страницы только внутри этой ветки.
  it('reaches the island builder only from the server branch', () => {
    const source = read('components/travel/stableContent/articleBodyIslandSource.ts')
    expect(source).not.toMatch(/^import\s+(?!type\b)[^\n]*articleBodyIsland'/m)
    expect(source).toMatch(/if \(process\.env\.EXPO_SERVER\) \{\s*const \{ buildArticleBodyIslandHtml \} =\s*require\('@\/components\/travel\/stableContent\/articleBodyIsland'\)/)
    for (const file of ['components/travel/TravelDescription.tsx', 'components/travel/TravelDescriptionHtml.web.tsx']) {
      expect(read(file)).not.toMatch(/stableContent\/articleBody(Island|Structure|Layout)'/)
    }
  })
})
