import ts from 'typescript'

const PLURAL_SUFFIX = /_(?:zero|one|two|few|many|other)$/
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

type FileFacts = { literals: Set<string>; namespaces: Set<string> }

/** Составной ключ называет хотя бы часть имени, а не одно пространство: `travel:${key}` не в счёт. */
const namesKey = (text: string) => text.replace(/^\w+:/, '').replace(/[^a-zA-Z]/g, '').length >= 3

/**
 * Ключи перевода, до которых дотягиваются исходники: целиком (`ns:key`), шаблоном
 * (`ns:key.${name}`), склейкой с началом `'ns:key.'` или коротким именем в файле,
 * который называет это пространство. Комментарии ключ не держат.
 */
export function createKeyUsage(sources: Array<{ file: string; text: string }>, namespaces: string[]) {
  const all = new Set<string>()
  const files: FileFacts[] = []
  const patterns: RegExp[] = []
  const prefixes: string[] = []
  const known = new Set(namespaces)
  const mention = new RegExp(`\\b(?:${namespaces.join('|')})(?::|['"\`])`)

  for (const { file, text } of sources) {
    if (!mention.test(text)) continue
    const facts: FileFacts = { literals: new Set(), namespaces: new Set() }
    const note = (value: string) => {
      const namespace = value.split(':', 1)[0]
      if (known.has(namespace)) facts.namespaces.add(namespace)
    }
    const visit = (node: ts.Node) => {
      if (ts.isStringLiteralLike(node)) {
        all.add(node.text)
        facts.literals.add(node.text)
        note(node.text)
        // Начало имени держат и склейка на месте, и константа `const KEY = 'map:screen.'`.
        if (/^[\w:.-]+[._]$/.test(node.text) && namesKey(node.text) && known.has(node.text.split(':', 1)[0])) prefixes.push(node.text)
      } else if (ts.isTemplateExpression(node)) {
        const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)]
        note(node.head.text)
        if (/^[\w:.-]*$/.test(parts.join('')) && namesKey(parts.join(''))) {
          patterns.push(new RegExp(`^${parts.map(escapeRegExp).join('[\\w.-]+')}$`))
        }
      }
      ts.forEachChild(node, visit)
    }
    const kind = /\.[jt]sx$|\.[cm]?js$/.test(file) ? ts.ScriptKind.TSX : file.endsWith('.json') ? ts.ScriptKind.JSON : ts.ScriptKind.TS
    visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind))
    files.push(facts)
  }

  return (namespace: string, rawKey: string): boolean => {
    const names = [rawKey, rawKey.replace(PLURAL_SUFFIX, '')]
    const full = names.map((name) => `${namespace}:${name}`)
    if (full.some((name) => all.has(name))) return true
    if (patterns.some((pattern) => [...full, ...names].some((name) => pattern.test(name)))) return true
    if (prefixes.some((prefix) => full[0].startsWith(prefix))) return true
    if (!names.some((name) => all.has(name))) return false
    return files.some((facts) => facts.namespaces.has(namespace) && names.some((name) => facts.literals.has(name)))
  }
}
