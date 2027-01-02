import type { SupportedLocale } from '@/i18n';
import type { ArticleEditorVariant } from './articleEditor.types';
import { getNativeToolbarMarkup } from './articleEditorConfig';
import { NATIVE_ARTICLE_STRUCTURE_SCRIPT } from './articleEditorNativeStructure';
import { INVALID_ANCHOR_ID_PATTERN } from '@/utils/htmlUtils';
import { QUILL_JS, QUILL_SNOW_CSS } from '@/utils/quillInlineAsset';
import { serializeForInlineScript } from '@/utils/webViewBridge';

export type NativeEditorTheme = {
  borderColor: string;
  codeBackgroundColor: string;
  linkColor: string;
  surfaceColor: string;
  surfaceElevatedColor: string;
  textColor: string;
  textSecondaryColor: string;
};

type NativeEditorHtmlParams = NativeEditorTheme & {
  placeholder: string;
  initialContent: string;
  variant: ArticleEditorVariant;
  locale?: SupportedLocale;
  sourceActivation: string;
};

/** Quill's selection caret is a live DOM node. It must not become saved HTML. */
export function stripQuillCursor(html: string): string {
  return String(html ?? '').replace(/<span\b[^>]*class=(["'])[^"']*\bql-cursor\b[^"']*\1[^>]*>[\s\S]*?<\/span>/gi, '');
}

export function buildArticleEditorNativeHtml({
  borderColor,
  codeBackgroundColor,
  linkColor,
  placeholder,
  initialContent,
  surfaceColor,
  surfaceElevatedColor,
  textColor,
  textSecondaryColor,
  variant,
  locale,
  sourceActivation,
}: NativeEditorHtmlParams): string {
  const toolbarMarkup = getNativeToolbarMarkup(variant, locale);
  const compactToolbarCss =
    variant === 'compact'
      ? `
      #toolbar .ql-formats { margin-right: 8px; }
      .ql-toolbar button { width: 32px; height: 32px; }
    `
      : '';

  return `
<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>${QUILL_SNOW_CSS}</style>
  <style>
    :root {
      --editor-borderColor: ${borderColor};
      --editor-codeBackgroundColor: ${codeBackgroundColor};
      --editor-linkColor: ${linkColor};
      --editor-surfaceColor: ${surfaceColor};
      --editor-surfaceElevatedColor: ${surfaceElevatedColor};
      --editor-textColor: ${textColor};
      --editor-textSecondaryColor: ${textSecondaryColor};
    }
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      padding: 0;
      margin: 0;
      background: var(--editor-surfaceColor);
      color: var(--editor-textColor);
    }
    #editor-container {
      height: 100vh;
      display: flex;
      flex-direction: column;
    }
    /* Панель форматирования пристёгнута СНИЗУ (см. порядок в разметке).
       Системное меню выделения ("Вырезать / Копировать / …") Android и iOS рисуют
       НАД выделенным текстом, поэтому верхняя панель оказывалась под ним и вставить
       ссылку/картинку в выделение было нечем. */
    #toolbar {
      background: var(--editor-surfaceElevatedColor);
      border: 0;
      border-top: 1px solid var(--editor-borderColor);
      padding: 8px;
      flex-shrink: 0;
    }
    .ql-container {
      flex: 1;
      font-size: 16px;
      overflow-y: auto;
      -webkit-overflow-scrolling: touch;
      border: none;
    }
    .ql-editor {
      /* Нижний запас, чтобы последняя строка не прилипала к панели: системное
         меню выделения рисуется в этом зазоре, а не поверх кнопок. */
      padding: 16px 16px 72px;
      min-height: 100%;
      color: var(--editor-textColor);
    }
    .ql-editor img {
      max-width: 100%;
      height: auto;
      display: block;
      margin: 12px auto;
    }
    .ql-editor.ql-blank::before {
      color: var(--editor-textSecondaryColor);
      font-style: normal;
    }
    /* Тема quill.snow нарисована под светлый фон: иконки панели #444, ссылки #06c,
       рамки #ccc/#000, подложка кода #f0f0f0 и белый тултип. На тёмной теме панель
       пропадает (#444 на тёмной подложке — около 1.4:1), поэтому вся эта палитра
       переопределяется токенами темы. */
    .ql-toolbar .ql-stroke,
    .ql-toolbar .ql-stroke-miter {
      stroke: var(--editor-textSecondaryColor);
    }
    .ql-toolbar .ql-fill,
    .ql-toolbar .ql-stroke.ql-fill {
      fill: var(--editor-textSecondaryColor);
    }
    .ql-toolbar button,
    .ql-toolbar .ql-picker,
    .ql-toolbar .ql-picker-label,
    .ql-toolbar .ql-picker-item {
      color: var(--editor-textSecondaryColor);
    }
    .ql-toolbar button.ql-active,
    .ql-toolbar .ql-picker-label.ql-active,
    .ql-toolbar .ql-picker-item.ql-selected {
      color: var(--editor-linkColor);
    }
    .ql-toolbar button.ql-active .ql-stroke,
    .ql-toolbar .ql-picker-label.ql-active .ql-stroke {
      stroke: var(--editor-linkColor);
    }
    .ql-toolbar button.ql-active .ql-fill,
    .ql-toolbar .ql-picker-label.ql-active .ql-fill {
      fill: var(--editor-linkColor);
    }
    .ql-toolbar .ql-picker-options {
      background-color: var(--editor-surfaceElevatedColor);
      border-color: var(--editor-borderColor);
    }
    /* The toolbar stays at the bottom. Its heading menu opens upward by
       default; the visual viewport resize handler clamps the actual popup. */
    #toolbar .ql-picker.ql-header .ql-picker-options {
      top: auto;
      bottom: 100%;
      max-width: calc(100vw - 8px);
      max-height: calc(100vh - 8px);
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      z-index: 20;
    }
    .ql-editor a {
      color: var(--editor-linkColor);
    }
    .ql-snow .ql-editor blockquote {
      border-left-color: var(--editor-borderColor);
      color: var(--editor-textSecondaryColor);
    }
    .ql-snow .ql-editor code {
      background-color: var(--editor-codeBackgroundColor);
      color: var(--editor-textColor);
    }
    .ql-editor td {
      border-color: var(--editor-textSecondaryColor);
    }
    .ql-snow .ql-editor li > .ql-ui {
      color: var(--editor-textSecondaryColor);
    }
    .ql-snow .ql-tooltip {
      background-color: var(--editor-surfaceElevatedColor);
      border-color: var(--editor-borderColor);
      color: var(--editor-textColor);
    }
    .ql-snow .ql-tooltip a {
      color: var(--editor-linkColor);
    }
    .ql-snow .ql-tooltip input[type=text] {
      background-color: var(--editor-surfaceColor);
      border-color: var(--editor-borderColor);
      color: var(--editor-textColor);
    }
    ${compactToolbarCss}
  </style>
</head>
<body>
  <div id="editor-container">
    <div id="editor"></div>
    <!-- Панель форматирования идёт ПОСЛЕ редактора: на телефоне она док-бар над
         клавиатурой, который не перекрывается системным меню выделения. -->
    <div id="toolbar">
      ${toolbarMarkup}
    </div>
  </div>

  <script>${QUILL_JS}</script>
  <script>
    var INITIAL_PLACEHOLDER = ${placeholder};
    var INITIAL_CONTENT = ${initialContent};
    var SOURCE_ACTIVATION = ${serializeForInlineScript(sourceActivation)};
    var DOCUMENT_ACTIVATION = String(Date.now()) + ":" + String(Math.random());
    function postNativeMessage(message) {
      message.sourceActivation = SOURCE_ACTIVATION;
      message.documentActivation = DOCUMENT_ACTIVATION;
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    }

    // Host contract: normalizeAnchorId() already ran before insert-anchor.
    // Validate the shared canonical grammar at the HTML insertion boundary.
    var invalidAnchorPattern = new RegExp(${serializeForInlineScript(INVALID_ANCHOR_ID_PATTERN.source)}, ${serializeForInlineScript(INVALID_ANCHOR_ID_PATTERN.flags)});
    function readCanonicalAnchorId(value) {
      return typeof value === 'string' && value.length > 0 && value === value.toLowerCase() &&
        !invalidAnchorPattern.test(value) && !/^-|-$|--/.test(value) ? value : '';
    }

    var idFormatRegistered = false;
    try {
      var Parchment = Quill.import('parchment');
      // Quill 2 exports Attributor itself, not Attributor.Attribute.
      var IdAttribute = new Parchment.Attributor('id', 'id', { scope: Parchment.Scope.INLINE_ATTRIBUTE });
      Quill.register(IdAttribute, true);
      idFormatRegistered = true;
    } catch (e) {
    }

    ${NATIVE_ARTICLE_STRUCTURE_SCRIPT}
    var softBreakRegistered = registerSoftBreak(Quill);

    var quill = new Quill('#editor', {
      theme: 'snow',
      modules: {
        toolbar: '#toolbar',
        history: {
          delay: 1000,
          maxStack: 100,
          userOnly: true
        },
        clipboard: {
          matchVisual: false
        }
      },
      placeholder: INITIAL_PLACEHOLDER,
    });

    // Quill repeats IDs across formatted runs and drops empty spans. Keep a
    // single span target and all visible text/formatting. Clipboard insertions
    // reserve IDs whose original target is outside the replaced selection;
    // host replacement does not inherit IDs from the previous document.
    if (idFormatRegistered) {
      var AnchorDelta = Quill.import('delta');
      var clipboard = quill.clipboard;
      var reserved = new Set();
      function withRetainedIds(index, length, action) {
        var previous = reserved;
        reserved = new Set();
        var before = quill.getContents(0, index);
        var after = quill.getContents(index + length, Math.max(0, quill.getLength() - index - length));
        before.ops.concat(after.ops).forEach(function(op) {
          if (op.attributes && typeof op.attributes.id === 'string') reserved.add(op.attributes.id);
        });
        try { return action(); } finally { reserved = previous; }
      }
      var convert = clipboard.convert.bind(clipboard);
      clipboard.convert = function() {
        var delta = convert.apply(null, arguments);
        var counts = new Map();
        delta.ops.forEach(function(op) {
          var id = op.attributes && op.attributes.id;
          if (typeof id === 'string' && id) counts.set(id, (counts.get(id) || 0) + 1);
        });
        if (!counts.size) return delta;
        var seen = new Set(reserved);
        var result = new AnchorDelta();
        delta.ops.forEach(function(op) {
          var id = op.attributes && op.attributes.id;
          if (typeof id !== 'string' || !id) { result.push(op); return; }
          var attributes = Object.assign({}, op.attributes);
          delete attributes.id;
          if (!seen.has(id)) {
            seen.add(id);
            if (counts.get(id) === 1 && !Object.keys(attributes).length &&
                typeof op.insert === 'string' && op.insert.indexOf('\\n') === -1) {
              result.push(op);
              return;
            }
            result.insert('\u200b', { id: id });
          }
          if (op.insert !== '\u200b') result.insert(op.insert, attributes);
        });
        return result;
      };
      var pasteHtml = clipboard.dangerouslyPasteHTML.bind(clipboard);
      clipboard.dangerouslyPasteHTML = function(index) {
        var args = arguments;
        return typeof index === 'number' ? withRetainedIds(index, 0, function() {
          return pasteHtml.apply(null, args);
        }) : pasteHtml.apply(null, args);
      };
      var paste = clipboard.onPaste.bind(clipboard);
      clipboard.onPaste = function(range, data) {
        return withRetainedIds(range.index, range.length, function() { return paste(range, data); });
      };
      clipboard.addMatcher('span[id]', function(node, delta) {
        var id = node.getAttribute('id');
        return id && !delta.ops.some(function(op) { return op.attributes && op.attributes.id === id; })
          ? new AnchorDelta().insert('\u200b', { id: id }).concat(delta) : delta;
      });
    }

    // Quill turns every <br> into a new paragraph. A line break inside a line is
    // the soft-break embed instead, as in the web editor.
    if (softBreakRegistered) {
      var BreakDelta = Quill.import('delta');
      quill.clipboard.addMatcher('BR', function(node, delta) {
        return !node.classList.contains(SOFT_BREAK_CLASS) && isStructuralBreak(node)
          ? delta : new BreakDelta().insert({ softbreak: true });
      });
    }

    try {
      var toolbar = quill.getModule('toolbar');
      if (toolbar && typeof toolbar.addHandler === 'function') {
        toolbar.addHandler('image', function() {
          postNativeMessage({ type: 'request-image-upload' });
        });
      }
    } catch (e) {
    }

    // Snow replaces the native select with a custom picker. Its generated
    // actionable children need names, not merely the hidden select's label.
    var headerPicker = document.querySelector('#toolbar .ql-picker.ql-header');
    if (headerPicker) {
      var headerLabel = headerPicker.querySelector('.ql-picker-label');
      var syncHeaderPickerAccessibility = function() {
        var label = headerPicker.getAttribute('aria-label');
        if (headerLabel && label) headerLabel.setAttribute('aria-label', label);
        Array.from(headerPicker.querySelectorAll('.ql-picker-item')).forEach(function(item) {
          var name = item.getAttribute('data-label');
          if (name) item.setAttribute('aria-label', name);
          item.setAttribute('aria-pressed', String(item.classList.contains('ql-selected')));
        });
      };
      // Snow expands its custom menu synchronously on the header label.
      // Do not move the toolbar or scroll the editor. Clamp the fixed menu to
      // visualViewport (keyboard and rotation) and scroll only the menu itself.
      var headerOptions = headerPicker.querySelector('.ql-picker-options');
      var placeHeaderOptions = function() {
        if (!headerOptions || !headerPicker.classList.contains('ql-expanded')) return;
        var viewport = window.visualViewport;
        var topEdge = (viewport ? viewport.offsetTop : 0) + 4;
        var leftEdge = (viewport ? viewport.offsetLeft : 0) + 4;
        var bottomEdge = (viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - 4;
        var rightEdge = (viewport ? viewport.offsetLeft + viewport.width : window.innerWidth) - 4;
        var anchor = headerPicker.getBoundingClientRect();
        var above = Math.max(0, anchor.top - topEdge);
        var below = Math.max(0, bottomEdge - anchor.bottom);
        var upward = above >= below;
        var available = Math.max(1, upward ? above : below);
        var naturalHeight = headerOptions.scrollHeight + 2;
        var height = Math.min(naturalHeight, available);
        headerOptions.style.position = 'fixed';
        // Snow's min-width:100% means the picker only while the menu is absolute.
        // Fixed, it is the whole screen and overrides max-width (#4304).
        headerOptions.style.minWidth = anchor.width + 'px';
        var width = Math.min(Math.max(1,rightEdge-leftEdge),headerOptions.offsetWidth || anchor.width);
        headerOptions.style.bottom = 'auto';
        headerOptions.style.maxHeight = height + 'px';
        headerOptions.style.maxWidth = Math.max(1,rightEdge-leftEdge) + 'px';
        headerOptions.style.top = Math.max(topEdge, Math.min(bottomEdge-height, upward ? anchor.top-height : anchor.bottom)) + 'px';
        headerOptions.style.left = Math.max(leftEdge, Math.min(rightEdge-width, anchor.left)) + 'px';
      };
      var repositionHeaderOptions = function() { window.requestAnimationFrame(placeHeaderOptions); };
      new MutationObserver(repositionHeaderOptions).observe(headerPicker,{attributes:true,attributeFilter:['class']});
      window.addEventListener('resize',repositionHeaderOptions);
      if (window.visualViewport) {
        window.visualViewport.addEventListener('resize',repositionHeaderOptions);
        window.visualViewport.addEventListener('scroll',repositionHeaderOptions);
      }
      syncHeaderPickerAccessibility();
      quill.on('editor-change', syncHeaderPickerAccessibility);
    }

    // Quill drops an inline node with no character, so an empty id span never
    // reaches publish. A zero-width space is the same anchor the insert button writes.
    function keepEmptyAnchors(html) {
      return String(html || '').replace(
        new RegExp('<span\\\\b([^>]*\\\\bid\\\\s*=\\\\s*(["\\'])[^"\\']+\\\\2[^>]*)>\\\\s*</span>', 'gi'),
        '<span$1>&#8203;</span>',
      );
    }

    function htmlForHost() {
      var root = quill.root;
      var html = String(root && root.innerHTML || '');
      if (!root || typeof root.cloneNode !== 'function') return html;
      var clone = root.cloneNode(true);
      if (!clone || typeof clone.querySelectorAll !== 'function') return html;
      if (hasUnusedWorkingLine(root)) clone.removeChild(clone.lastElementChild);
      var cursors = clone.querySelectorAll('.ql-cursor');
      for (var i = 0; i < cursors.length; i++) {
        var cursor = cursors[i];
        if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
      }
      function groupsOf(element) {
        var groups = new Map();
        element.querySelectorAll('span[id],strong[id],b[id],em[id],i[id],u[id],s[id],a[id],code[id],sub[id],sup[id]').forEach(function(node) {
          var id = node.getAttribute('id');
          if (!id) return;
          var nodes = groups.get(id) || [];
          nodes.push(node);
          groups.set(id, nodes);
        });
        return Array.from(groups.entries()).filter(function(entry) {
          return entry[1].length > 1 || entry[1][0].tagName !== 'SPAN';
        });
      }
      groupsOf(clone).forEach(function(entry) {
        var anchor = document.createElement('span');
        anchor.setAttribute('id', entry[0]);
        anchor.textContent = '\u200b';
        var nodes = entry[1];
        nodes[0].parentNode.insertBefore(anchor, nodes[0]);
        nodes.forEach(function(node) { node.removeAttribute('id'); });
      });
      return restoreInlineBreaks(clone.innerHTML);
    }

    // Inserting at 0 leaves the cursor at the end: a photo or anchor added before any tap belongs there.
    function replaceDocument(html, source) {
      quill.clipboard.dangerouslyPasteHTML(0, keepEmptyAnchors(html), source);
      rememberWorkingLine(quill.root, String(html || ''));
    }
    replaceDocument(INITIAL_CONTENT, 'silent');

    // The keyboard belongs to the host: it scrolls the form to the line being edited.
    // React Native sees neither the focus nor the caret of this document.
    var reportedCaret = '';
    var caretRequested = false;
    function reportCaret() {
      caretRequested = false;
      var range = quill.getSelection();
      var bounds = range && quill.getBounds(range.index + range.length);
      var message = { type: 'editor-blur' };
      if (bounds) {
        var viewportTop = window.visualViewport ? window.visualViewport.offsetTop : 0;
        message = {
          type: 'editor-caret',
          top: Math.round(quill.container.getBoundingClientRect().top + bounds.top - viewportTop),
          height: Math.round(bounds.height)
        };
      }
      var caret = JSON.stringify(message);
      if (caret === reportedCaret || (!bounds && !reportedCaret)) return;
      reportedCaret = caret;
      postNativeMessage(message);
    }
    function requestCaretReport() {
      if (caretRequested) return;
      caretRequested = true;
      window.requestAnimationFrame(reportCaret);
    }
    quill.on('editor-change', requestCaretReport);
    // Quill is silent about a tap that leaves the caret where it was: the first one in an
    // empty text, or the return from a native field. The host still has to show the line.
    function reportCaretAgain() {
      reportedCaret = '';
      requestCaretReport();
    }
    quill.root.addEventListener('focus', reportCaretAgain);
    quill.root.addEventListener('click', reportCaretAgain);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', requestCaretReport);
      window.visualViewport.addEventListener('scroll', requestCaretReport);
    }

    // Loading HTML also places a caret. Only a position chosen by the author
    // should survive replacement; otherwise keep the new document's end.
    var hasAuthorSelection = false;
    // Quill also emits 'user' for bridge commands (including undo/redo).
    // Publish those edits without treating their caret as an author's tap.
    var handlingHostCommand = false;
    quill.on('selection-change', function(range, oldRange, source) {
      if (!handlingHostCommand && source === 'user' && range) hasAuthorSelection = true;
    });

    // Send user edits before the native host can close the editor or advance
    // the wizard. Persistence is debounced by the owning form, not this bridge.
    quill.on('text-change', function(delta, oldDelta, source) {
      if (source !== 'user') return;
      if (!handlingHostCommand) hasAuthorSelection = true;
      postNativeMessage({
        type: 'content-change',
        html: htmlForHost(),
        source: source
      });
    });

    function handleHostMessage(e) {
      var previousHostCommand = handlingHostCommand;
      handlingHostCommand = true;
      try {
        var data = JSON.parse(e.data);
        if (!data || data.sourceActivation !== SOURCE_ACTIVATION || data.documentActivation !== DOCUMENT_ACTIVATION) return;

        // Only the document on screen receives this command, so its answer proves it is live.
        if (data.type === 'prove-document') {
          postNativeMessage({ type: 'document-proof', nonce: data.nonce });
          return;
        }

        if (data.type === 'set-theme' && data.theme && typeof data.theme === 'object') {
          // Updating paint only preserves Quill selection, history and live content.
          var themeKeys = ['borderColor', 'codeBackgroundColor', 'linkColor', 'surfaceColor', 'surfaceElevatedColor', 'textColor', 'textSecondaryColor'];
          for (var themeIndex = 0; themeIndex < themeKeys.length; themeIndex++) {
            var themeKey = themeKeys[themeIndex];
            if (typeof data.theme[themeKey] === 'string') {
              document.documentElement.style.setProperty('--editor-' + themeKey, data.theme[themeKey]);
            }
          }
        }

        if (data.type === 'set-content') {
          var selection = quill.getSelection();
          hasAuthorSelection = hasAuthorSelection && Boolean(selection);
          quill.setText('', 'silent');
          replaceDocument(data.html, 'api');
          var pastedCursors = quill.root.querySelectorAll('.ql-cursor');
          for (var cursorIndex = 0; cursorIndex < pastedCursors.length; cursorIndex++) {
            var pastedCursor = pastedCursors[cursorIndex];
            if (pastedCursor.parentNode) pastedCursor.parentNode.removeChild(pastedCursor);
          }

          if (hasAuthorSelection) {
            quill.setSelection(Math.min(selection.index, quill.getLength() - 1), 0, 'silent');
          }
        }

        if (data.type === 'insert-image') {
          var range = quill.getSelection() || { index: quill.getLength() - 1, length: 0 };
          quill.insertEmbed(range.index, 'image', data.url, 'user');
          quill.setSelection(range.index + 1, 0);
        }

        if (data.type === 'undo') {
          quill.history.undo();
        }

        if (data.type === 'redo') {
          quill.history.redo();
        }

        if (data.type === 'insert-anchor') {
          var id = readCanonicalAnchorId(data.id);
          var duplicate = Array.from(quill.root.querySelectorAll('[id]')).some(function(node) {
            return node.getAttribute('id') === id;
          });
          if (!id || !idFormatRegistered || duplicate) {
            postNativeMessage({ type: 'anchor-insert-error' });
            return;
          }
          var range = quill.getSelection() || { index: quill.getLength() - 1, length: 0 };
          quill.history.cutoff();
          quill.clipboard.dangerouslyPasteHTML(range.index, '<span id="' + id + '">&#8203;</span>', 'user');
          quill.history.cutoff();
          quill.setSelection(range.index + 1, 0);
          // Keep the anchor as its own target when the user types next to it.
          quill.format('id', false, 'silent');
        }
      } catch (err) {
        console.error('Error processing message:', err);
      } finally {
        handlingHostCommand = previousHostCommand;
      }
    }

    // ВАЖНО: RN доставляет webViewRef.postMessage() на Android в document, а на
    // iOS — в window. Раньше слушатель висел только на window, поэтому на Android
    // НИ ОДНА команда из RN не доходила: вставка фото, undo/redo, якорь и внешняя
    // подстановка контента были мертвы. Слушаем оба источника (как в native-картах).
    document.addEventListener('message', handleHostMessage);
    window.addEventListener('message', handleHostMessage);

    postNativeMessage({ type: 'ready' });
  </script>
</body>
</html>
  `;
}
