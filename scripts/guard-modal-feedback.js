#!/usr/bin/env node
// #2440: native Modal feedback must live in the retained presentation layer.
// Registered roots are checked structurally, including visibility and imports.
// New direct toast/action/report consumers in a native Modal require a policy;
// web-only branches are proved from their source rather than exempted by name.
// Feedback is also transitive (PlaceCommentsPanel -> PlaceCommentItem ->
// ContentSafetyActions -> showToast): a component rendered inside a native
// Modal that resolves (Metro native rules) to a local module reaching feedback
// counts as feedback of that Modal.
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const MODAL_FEEDBACK_ROOTS = [
  ['components/travel/FullscreenGallery.tsx', 'visible'],
  ['components/quests/QuestModalSheet.tsx', 'visible'],
  ['components/travel/stepRoute/PointEditorSheet.tsx', 'visible'],
  ['components/MapPage/TravelMap.native.tsx', 'Boolean(selectedPoint)'],
  ['components/achievements/ShareBadgeSheet.tsx', 'visible'],
  ['components/achievements/PeerBadgePickerSheet.tsx', 'visible'],
  ['components/quests/ShareQuestResultSheet.tsx', 'visible'],
  ['components/article/ArticleEditor.ios.tsx', 'anchorModalVisible'],
  ['components/travel/ContentUpsertSection.tsx', 'isDescriptionFullscreen'],
  ['components/quests/QuestFullMap.native.tsx', 'fullscreenVisible'],
  // Always-mounted discussion sheet: the parent unmounts it on close, so the
  // bare `visible` prop (normalized to 'true') is its whole lifecycle.
  ['components/places/PlaceCommentsPanel.tsx', 'true'],
].map(([file, visible]) => ({ file, visible, policy: 'host' }))

// These are lifecycle policies, not permission to leave a retained modal unhosted.
const TRANSIENT_MODALS = [
  {
    file: 'components/safety/ReportReasonSheet.tsx', visible: 'visible', policy: 'report-parent',
    reason: 'Success closes this temporary reason sheet; the toast belongs to its retained parent (or app root). A host here would disappear on success.',
  },
  {
    file: 'components/quests/QuestFullMap.native.tsx', visible: 'exportMenuVisible', policy: 'export-parent',
    reason: 'Every export action closes this menu first; fullscreen export feedback belongs to the retained fullscreenVisible modal above.',
  },
  {
    file: 'components/travel/TravelStatusButton.tsx', visible: 'modalOpen', policy: 'status-parent',
    reason: 'Every status mutation closes the temporary sheet before run(); feedback belongs to the retained parent or app root.',
  },
]

const normalize = (value) => value.replace(/\s+/g, '')
const jsxName = (node) => (ts.isJsxElement(node) ? node.openingElement.tagName : node.tagName).getText()
const opening = (node) => ts.isJsxElement(node) ? node.openingElement : node
const attribute = (node, name) => {
  const attr = opening(node).attributes.properties.find((item) => ts.isJsxAttribute(item) && item.name.getText() === name)
  if (!attr) return undefined
  if (!attr.initializer) return 'true'
  return normalize(ts.isJsxExpression(attr.initializer) ? attr.initializer.expression?.getText() ?? '' : attr.initializer.getText())
}

const scriptKind = (file) => {
  if (/\.ts$/.test(file)) return ts.ScriptKind.TS
  if (/\.tsx$/.test(file)) return ts.ScriptKind.TSX
  return ts.ScriptKind.JSX
}
const isLocalSpecifier = (module) => module.startsWith('@/') || module.startsWith('.')

function sourceInfo(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file))
  const nativeModals = new Set()
  const bottomSheets = new Set()
  const hosts = new Set()
  const rawHosts = new Set()
  const feedback = new Set()
  const webAliases = new Set()
  // Local binding -> local module specifier, for components rendered as JSX.
  const localImports = new Map()
  const reExports = []
  source.statements.forEach((node) => {
    if (ts.isExportDeclaration(node) && !node.isTypeOnly && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier) && isLocalSpecifier(node.moduleSpecifier.text)) reExports.push(node.moduleSpecifier.text)
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) return
    const module = node.moduleSpecifier.text
    const clause = node.importClause
    if (clause && !clause.isTypeOnly && isLocalSpecifier(module)) {
      if (clause.name) localImports.set(clause.name.text, module)
      if (clause.namedBindings && ts.isNamespaceImport(clause.namedBindings)) localImports.set(clause.namedBindings.name.text, module)
      if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) {
        clause.namedBindings.elements.forEach((item) => { if (!item.isTypeOnly) localImports.set(item.name.text, module) })
      }
    }
    if (module === 'react-native' && clause?.name) nativeModals.add(`${clause.name.text}.Modal`)
    // BottomSheet owns a native Modal too. Its modalContent slot retains hosts
    // and nested presentations at the full-screen layer, outside the panel.
    if (module === '@/components/ui/BottomSheet' && clause?.name) {
      nativeModals.add(clause.name.text)
      bottomSheets.add(clause.name.text)
    }
    if (module === 'react-native-toast-message' && clause?.name) {
      rawHosts.add(clause.name.text)
      feedback.add(`${clause.name.text}.show`)
    }
    if (module === '@/components/ui/ModalToastHost' && clause?.name) hosts.add(clause.name.text)
    if (module === '@/components/ui/ToastHost' && clause?.name) rawHosts.add(clause.name.text)
    if (module === '@/components/safety/ContentSafetyActions' && clause?.name) feedback.add(clause.name.text)
    if (clause?.namedBindings && ts.isNamespaceImport(clause.namedBindings)) {
      const name = clause.namedBindings.name.text
      if (module === 'react-native') nativeModals.add(`${name}.Modal`)
      if (/^@\/utils\/toast(?:\.native)?$/.test(module)) {
        feedback.add(`${name}.showToast`)
        feedback.add(`${name}.showToastMessage`)
      }
    }
    if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) {
      clause.namedBindings.elements.forEach((item) => {
        const imported = (item.propertyName ?? item.name).text
        if (module === 'react-native' && imported === 'Modal') nativeModals.add(item.name.text)
        if (['showToast', 'showToastMessage', 'useActionFeedback', 'useReportContent', 'useContentSafetyActions'].includes(imported)) feedback.add(item.name.text)
      })
    }
  })
  const modals = []
  let usesFeedback = false
  // Feedback this module emits towards whichever host is on top (hosts excluded).
  let emitsFeedback = false
  const renderedLocal = new Set()
  const declarations = new Map()
  const visit = (node) => {
    if (ts.isVariableDeclaration(node) && node.initializer && /^Platform\.OS===['"]web['"]$/.test(normalize(node.initializer.getText()))) webAliases.add(node.name.getText())
    if ((ts.isVariableDeclaration(node) || ts.isFunctionDeclaration(node)) && node.name && ts.isIdentifier(node.name)) {
      declarations.set(node.name.text, [...(declarations.get(node.name.text) ?? []), node])
    }
    if (ts.isCallExpression(node) && feedback.has(node.expression.getText())) { usesFeedback = true; emitsFeedback = true }
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      if (feedback.has(jsxName(node))) emitsFeedback = true
      if (feedback.has(jsxName(node)) || hosts.has(jsxName(node)) || rawHosts.has(jsxName(node))) usesFeedback = true
      if (nativeModals.has(jsxName(node))) modals.push(node)
      const base = jsxName(node).split('.')[0]
      if (localImports.has(base)) renderedLocal.add(localImports.get(base))
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return { file, source, modals, bottomSheets, hosts, rawHosts, usesFeedback, emitsFeedback, webAliases, localImports, renderedLocal, reExports, declarations }
}

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx']
// Metro on iOS/Android: per extension `.<platform>`, then `.native`, then bare.
// `.web` files never enter a native bundle and are not candidates here.
const NATIVE_PLATFORM_SUFFIXES = [['.ios', '.native', ''], ['.android', '.native', '']]

function resolveNativeModules(rootDir, fromFile, specifier) {
  const base = specifier.startsWith('@/')
    ? specifier.slice(2)
    : path.posix.normalize(path.posix.join(path.posix.dirname(fromFile), specifier))
  const isFile = (rel) => fs.existsSync(path.join(rootDir, rel)) && fs.statSync(path.join(rootDir, rel)).isFile()
  const resolved = new Set()
  for (const suffixes of NATIVE_PLATFORM_SUFFIXES) {
    const first = (stem) => {
      if (SOURCE_EXTENSIONS.some((ext) => stem.endsWith(ext)) && isFile(stem)) return stem
      for (const ext of SOURCE_EXTENSIONS) {
        for (const suffix of suffixes) if (isFile(`${stem}${suffix}${ext}`)) return `${stem}${suffix}${ext}`
      }
      return undefined
    }
    const hit = first(base) ?? first(`${base}/index`)
    if (hit && !/\.web\.[jt]sx?$/.test(hit)) resolved.add(hit)
  }
  return [...resolved]
}

// Transitive feedback graph over local native modules; cycle-safe fixed point.
// Edges are rendered JSX components and local re-exports. Calls of local hooks
// are not edges: they converge on app-global session toasts (stores/authStore),
// which are not modal-scoped; the listed feedback hooks are matched by name.
function createFeedbackResolver(rootDir) {
  const nodes = new Map()
  // A registered retained root keeps its feedback inside its own ModalToastHost.
  const containedRoots = new Set(MODAL_FEEDBACK_ROOTS.map((entry) => entry.file))
  const load = (file) => {
    if (nodes.has(file)) return nodes.get(file)
    const node = { file, direct: false, deps: [], result: undefined }
    nodes.set(file, node)
    if (containedRoots.has(file)) return node
    const info = sourceInfo(file, fs.readFileSync(path.join(rootDir, file), 'utf8'))
    node.direct = info.emitsFeedback
    for (const specifier of new Set([...info.renderedLocal, ...info.reExports])) {
      node.deps.push(...resolveNativeModules(rootDir, file, specifier))
    }
    return node
  }
  const reaches = (start) => {
    const order = []
    const stack = [start]
    const seen = new Set()
    while (stack.length) {
      const file = stack.pop()
      if (seen.has(file)) continue
      seen.add(file)
      const node = load(file)
      order.push(node)
      stack.push(...node.deps)
    }
    let changed = true
    for (const node of order) if (node.result === undefined) node.result = node.direct
    while (changed) {
      changed = false
      for (const node of order) {
        if (!node.result && node.deps.some((dep) => nodes.get(dep).result)) { node.result = true; changed = true }
      }
    }
    return load(start).result
  }
  // Shortest module chain from a rendered component to the module emitting feedback.
  const chain = (start) => {
    const previous = new Map([[start, null]])
    const queue = [start]
    while (queue.length) {
      const file = queue.shift()
      const node = nodes.get(file)
      if (node.direct) {
        const trail = []
        for (let item = file; item; item = previous.get(item)) trail.unshift(item)
        return trail
      }
      for (const dep of node.deps) if (!previous.has(dep) && nodes.get(dep).result) { previous.set(dep, file); queue.push(dep) }
    }
    return [start]
  }
  return (fromFile, specifiers) => {
    for (const specifier of specifiers) {
      for (const file of resolveNativeModules(rootDir, fromFile, specifier)) if (reaches(file)) return chain(file)
    }
    return undefined
  }
}

// Local components rendered by this Modal, following same-file identifiers
// (`{list}`, `footer={footer}`, `renderItem={renderRow}`) to their declarations.
function modalLocalComponents(modal, info) {
  const specifiers = new Set()
  const seen = new Set()
  const visit = (node) => {
    if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
      const base = jsxName(node).split('.')[0]
      if (info.localImports.has(base)) specifiers.add(info.localImports.get(base))
    }
    if (ts.isIdentifier(node) && info.declarations.has(node.text) && !seen.has(node.text)) {
      seen.add(node.text)
      info.declarations.get(node.text).forEach((declaration) => {
        const body = ts.isVariableDeclaration(declaration) ? declaration.initializer : declaration.body
        if (body) visit(body)
      })
    }
    ts.forEachChild(node, visit)
  }
  visit(modal)
  return [...specifiers]
}

function isInModalContent(node, modal) {
  for (let parent = node.parent; parent && parent !== modal; parent = parent.parent) {
    if (ts.isJsxAttribute(parent) && parent.parent === opening(modal).attributes && parent.name.getText() === 'modalContent') return true
  }
  return false
}

function isWebBranch(node, webAliases) {
  const isWeb = (condition) => webAliases.has(condition.getText()) || /^Platform\.OS===['"]web['"]$/.test(normalize(condition.getText()))
  let child = node
  for (let parent = node.parent; parent; child = parent, parent = parent.parent) {
    if (ts.isConditionalExpression(parent) && child === parent.whenTrue && isWeb(parent.condition)) return true
    if (ts.isBinaryExpression(parent) && parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && child === parent.right && isWeb(parent.left)) return true
  }
  return false
}

function scanModalFeedback(rootDir) {
  const findings = []
  const entries = [...MODAL_FEEDBACK_ROOTS, ...TRANSIENT_MODALS]
  const files = new Set(entries.map((entry) => entry.file))
  const walk = (rel) => {
    const abs = path.join(rootDir, rel)
    if (!fs.existsSync(abs)) return
    for (const item of fs.readdirSync(abs, { withFileTypes: true })) {
      const file = `${rel}/${item.name}`
      if (item.isDirectory()) walk(file)
      else if (/\.(?:tsx|jsx)$/.test(item.name)) files.add(file)
    }
  }
  ;['app', 'components', 'screens'].forEach(walk)
  const transitiveFeedback = createFeedbackResolver(rootDir)
  for (const file of files) {
    const abs = path.join(rootDir, file)
    if (!fs.existsSync(abs)) { findings.push(`${file}: registered feedback root missing`); continue }
    const text = fs.readFileSync(abs, 'utf8')
    const info = sourceInfo(file, text)
    const expected = entries.filter((entry) => entry.file === file)
    // Metro chooses the native sibling for both iOS/Android; this base module's
    // direct Modal branches serve web only. The native sibling is scanned too.
    const nativeSibling = file.replace(/\.(tsx|jsx)$/, '.native.$1')
    const webOnly = /\.web\.(tsx|jsx)$/.test(file) || (!/\.(native|ios|android)\./.test(file) && fs.existsSync(path.join(rootDir, nativeSibling)))
    const seen = new Set()
    for (const modal of info.modals) {
      if (webOnly || isWebBranch(modal, info.webAliases)) continue
      const visible = attribute(modal, 'visible') ?? 'true'
      const entry = expected.find((item) => normalize(item.visible) === visible)
      if (!entry && info.usesFeedback) { findings.push(`${file}: native Modal visible=${visible} uses feedback outside registry`); continue }
      if (!entry) {
        const via = transitiveFeedback(file, modalLocalComponents(modal, info))
        if (via) findings.push(`${file}: native Modal visible=${visible} uses feedback outside registry (transitively via ${via.join(' -> ')})`)
        continue
      }
      seen.add(entry)
      const retainedHosts = []
      const inspect = (node) => {
        if (node !== modal && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && info.modals.includes(node)) return
        if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
          if (info.hosts.has(jsxName(node))) {
            retainedHosts.push(node)
            if (info.bottomSheets.has(jsxName(modal)) && !isInModalContent(node, modal)) findings.push(`${file}: BottomSheet ModalToastHost must use modalContent outside the panel`)
          }
          if (info.rawHosts.has(jsxName(node))) findings.push(`${file}: native Modal uses raw ToastHost; use ModalToastHost`)
        }
        ts.forEachChild(node, inspect)
      }
      inspect(modal)
      if (entry.policy === 'host') {
        if (retainedHosts.length !== 1 || attribute(retainedHosts[0], 'visible') !== visible) findings.push(`${file}: native Modal visible=${visible} needs one retained ModalToastHost with matching visible`)
      } else {
        if (!entry.reason || retainedHosts.length) findings.push(`${file}: transient feedback must remain with the retained parent, not a temporary host`)
        if (entry.policy === 'report-parent' && !/onSuccess:\s*\(\)\s*=>\s*\{[\s\S]*?close\(\)/.test(text)) findings.push(`${file}: report success no longer closes the transient sheet; re-review feedback policy`)
        if (entry.policy === 'export-parent') {
          for (const handler of ['shareAsPNG', 'shareAsGPX', 'shareAsGeoJSON']) {
            if (!new RegExp(`setExportMenuVisible\\(false\\);\\s*void ${handler}\\(`).test(modal.getText())) findings.push(`${file}: ${handler} must close export menu before feedback`)
          }
        }
        if (entry.policy === 'status-parent') {
          for (const handler of ['handleSelectStatus', 'handleConfirmDate', 'handleRemove']) {
            const declaration = info.source.statements.flatMap((statement) => ts.isFunctionDeclaration(statement) ? statement.body?.statements ?? [] : [])
              .flatMap((statement) => ts.isVariableStatement(statement) ? [...statement.declarationList.declarations] : [])
              .find((node) => node.name.getText() === handler)
            // The status sheet is now controlled by a discriminated dialog state.
            // Every mutation callback must close that state on its unconditional
            // path before it reaches run(); a nested/commented close is not proof.
            const callback = declaration?.initializer && ts.isCallExpression(declaration.initializer)
              ? declaration.initializer.arguments[0] : undefined
            const statements = callback && ts.isArrowFunction(callback) && ts.isBlock(callback.body)
              ? [...callback.body.statements] : []
            const close = statements.findIndex((statement) =>
              ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression) &&
              statement.expression.expression.getText() === 'setDialog' &&
              statement.expression.arguments.length === 1 &&
              /^\{\s*kind:\s*['"]closed['"]\s*\}$/.test(statement.expression.arguments[0].getText()))
            const run = statements.findIndex((statement) =>
              ts.isExpressionStatement(statement) && ts.isAwaitExpression(statement.expression) &&
              ts.isCallExpression(statement.expression.expression) &&
              statement.expression.expression.expression.getText() === 'run')
            const derivesClosedVisibility = /const modalOpen = dialog\.kind !== ['"]closed['"]/.test(text)
            if (!derivesClosedVisibility || close < 0 || run < 0 || close >= run) findings.push(`${file}: ${handler} must close status sheet before feedback`)
          }
        }
      }
    }
    for (const entry of expected) if (!seen.has(entry)) findings.push(`${file}: registered native Modal visible=${entry.visible} missing or changed`)
  }
  return findings
}

if (require.main === module) {
  const findings = scanModalFeedback(path.resolve(__dirname, '..'))
  if (findings.length) {
    console.error(`guard:modal-feedback: ${findings.join('\n')}`)
    process.exit(1)
  }
  console.log('guard:modal-feedback: ok')
}
module.exports = { MODAL_FEEDBACK_ROOTS, TRANSIENT_MODALS, scanModalFeedback, resolveNativeModules }
