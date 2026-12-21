'use strict'

// #4442: HTML/CSS-разметка в шаблонных строках (PDF-книга, печать квеста и
// плана поездки, стили статьи, редактора, маркеров и снимка карты) уходила в
// web-бандл со всеми отступами и комментариями исходника: терсер не трогает
// содержимое строк, а кириллица комментариев ещё и экранируется по 6 байт на
// символ. Браузеру они не нужны, а release total стоили ~79 КБ raw и ~8,9 КБ
// gzip (замер DEPLOY=0 на базе 800008302).
//
// Плагин в НЕтегированных шаблонных строках файлов из MARKUP_LITERAL_PATHS
// удаляет пробелы и табы сразу после перевода строки и комментарии `/* … */`
// (CSS и встроенного JS). Сам перевод строки остаётся, поэтому граница между
// токенами HTML/CSS/JS сохраняется, а ASI во встроенных <script> не меняется.
// Комментарий снимается, только если он начинается в начале строки или после
// пробела, `{`, `}`, `;`, `>`, и целиком лежит в одном фрагменте между `${…}`:
// `accept="image/*"` и комментарий с подстановкой внутри остаются как есть.
// Перевод строки внутри CSS-декларации тоже не нужен: после `{`, `;` или `="`
// перед `свойство:`, `}` или закрывающей кавычкой атрибута он снимается
// (`style="\ncolor: red;\n"` → `style="color: red;"`).
// Подключается только к production web (babel.config.js); jest и native
// получают исходник без изменений.
//
// Список — явный: в эти пути попадает только разметка, а текст пользователя
// подставляется выражением `${…}`, которое плагин не трогает. Внутри
// `white-space: pre/pre-wrap` отступ значим, поэтому новый путь добавляют лишь
// после проверки, что такие элементы в нём не начинают содержимое с перевода
// строки и отступа (текст стоит вплотную к открывающему тегу).
// Тегированные шаблоны (String.raw, css``) пропускаются: тег читает raw.

const path = require('path')

const MARKUP_LITERAL_PATHS = Object.freeze([
  'services/pdf-export/',
  'services/book/',
  'components/quests/printable/',
  'components/quests/QuestPrintable.tsx',
  'components/MapPage/Map/mapMarkerStyles.ts',
  'utils/mapSnapshot/',
  'components/travel/stableContent/webStyles/',
  'components/trips/planning/print/',
  'components/article/QuillEditor.web.tsx',
  'components/travel/WebMapComponent.styles.ts',
  'components/travel/WebMapLeafletLayers.tsx',
  'components/UserPoints/UserPointsMapWebLayers.tsx',
])

const INDENT_AFTER_NEWLINE = /\n[ \t]+/g
const BLOCK_COMMENT = /(^|[\s{};>])\/\*[\s\S]*?\*\//g
const DECLARATION_BREAK = /([{;]|=")\n(?=-?[a-z][a-z-]*\s*:|}|")/g
const HAS_MARKUP_WASTE = /\n|\/\*/

const isMarkupLiteralFile = (filename, projectRoot) => {
  if (!filename || !projectRoot) return false
  const relative = path.relative(projectRoot, filename).split(path.sep).join('/')
  if (relative.startsWith('..') || relative.includes('node_modules/')) return false
  return MARKUP_LITERAL_PATHS.some((prefix) => (prefix.endsWith('/') ? relative.startsWith(prefix) : relative === prefix))
}

// raw восстанавливается из cooked: экранируются только символы, которые иначе
// изменили бы значение шаблона, поэтому cooked после печати совпадает с новым.
const toRaw = (cooked) => cooked.replace(/\\|`|\$\{|\r/g, (match) => (match === '\r' ? '\\r' : `\\${match}`))

const collapseMarkupWhitespace = (cooked) => cooked
  .replace(BLOCK_COMMENT, '$1')
  .replace(INDENT_AFTER_NEWLINE, '\n')
  .replace(DECLARATION_BREAK, '$1')

function babelMarkupLiteralWhitespace(_api, options = {}) {
  const projectRoot = options.projectRoot
  return {
    name: 'metravel-markup-literal-whitespace',
    visitor: {
      TemplateLiteral(literalPath, state) {
        if (literalPath.parentPath.isTaggedTemplateExpression()) return
        if (!isMarkupLiteralFile(state.filename, projectRoot)) return
        for (const quasi of literalPath.node.quasis) {
          const { cooked } = quasi.value
          if (typeof cooked !== 'string' || !HAS_MARKUP_WASTE.test(cooked)) continue
          const next = collapseMarkupWhitespace(cooked)
          if (next === cooked) continue
          quasi.value = { raw: toRaw(next), cooked: next }
        }
      },
    },
  }
}

module.exports = babelMarkupLiteralWhitespace
module.exports.MARKUP_LITERAL_PATHS = MARKUP_LITERAL_PATHS
module.exports.isMarkupLiteralFile = isMarkupLiteralFile
module.exports.collapseMarkupWhitespace = collapseMarkupWhitespace
