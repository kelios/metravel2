import { serializeForInlineScript } from '@/utils/webViewBridge'
import { ARTICLE_BLOCK_TAG, EMPTY_ANCHOR, SOFT_BREAK_CLASS, SOFT_BREAK_MARKER } from './articleEditorQuillStructure'

const inlinePattern = (pattern: RegExp) =>
  `new RegExp(${serializeForInlineScript(pattern.source)}, ${serializeForInlineScript(pattern.flags)})`

/** The embed is an empty span: without this rule the two lines read as one. */
export const NATIVE_SOFT_BREAK_CSS = `.ql-editor .${SOFT_BREAK_CLASS}::after { content: "\\A"; white-space: pre; }`

/**
 * The same rules as `articleEditorQuillStructure.ts`, as source for the WebView page: Hermes
 * cannot serialize the functions themselves. Patterns are shared, and
 * `articleEditorNativeRuntime.test.ts` runs both editors on the same articles.
 */
export const NATIVE_ARTICLE_STRUCTURE_SCRIPT = `
    var SOFT_BREAK_CLASS = ${serializeForInlineScript(SOFT_BREAK_CLASS)};
    var articleBlockTag = ${inlinePattern(ARTICLE_BLOCK_TAG)};

    function registerSoftBreak(Parchment) {
      class SoftBreak extends Parchment.EmbedBlot {
        static create() {
          var node = document.createElement('span');
          node.className = SOFT_BREAK_CLASS;
          return node;
        }
        static value() { return true; }
      }
      SoftBreak.blotName = 'softbreak';
      SoftBreak.tagName = 'SPAN';
      SoftBreak.className = SOFT_BREAK_CLASS;
      Quill.register(SoftBreak, true);
    }

    function breakNeighbour(br, direction) {
      var node = br[direction];
      while (node && (node.nodeName === 'BR' || (node.nodeType === 3 && !node.textContent.trim()))) {
        node = node[direction];
      }
      return node;
    }

    function isBreakBetweenBlocks(br) {
      var neighbours = [breakNeighbour(br, 'previousSibling'), breakNeighbour(br, 'nextSibling')].filter(Boolean);
      return neighbours.length > 0 && neighbours.every(function(node) { return articleBlockTag.test(node.nodeName); });
    }

    function preserveArticleStructure(html) {
      var source = String(html || '').replace(${inlinePattern(EMPTY_ANCHOR)}, '<span$1>&#8203;</span>');
      if (!softBreakRegistered) return source;
      var body = new DOMParser().parseFromString(source, 'text/html').body;
      Array.from(body.querySelectorAll('br')).forEach(function(br) {
        var parent = br.parentElement;
        if (!parent || br.closest('pre') || isBreakBetweenBlocks(br)) return;
        var inline = Array.from(parent.childNodes).some(function(child) {
          if (child === br) return false;
          return child.nodeType !== 3 || child.textContent.replace(/\\uFEFF/g, '').trim().length > 0;
        });
        if (!inline) return;
        var marker = document.createElement('span');
        marker.className = SOFT_BREAK_CLASS;
        parent.replaceChild(marker, br);
      });
      return body.innerHTML;
    }

    function keepAnchorIdsOnSpans(root) {
      var seen = {};
      Array.from(root.querySelectorAll('[id]')).forEach(function(node) {
        var key = '#' + node.id;
        var isSpan = node.tagName === 'SPAN';
        if (isSpan && !seen[key]) { seen[key] = true; return; }
        if (!node.firstChild) return;
        var id = node.id;
        node.removeAttribute('id');
        if (seen[key]) {
          if (isSpan && node.attributes.length === 0) node.replaceWith.apply(node, Array.from(node.childNodes));
          return;
        }
        seen[key] = true;
        var anchor = document.createElement('span');
        anchor.id = id;
        anchor.append.apply(anchor, Array.from(node.childNodes));
        node.append(anchor);
      });
    }

    function restoreInlineBreaks(html) {
      return html.replace(${inlinePattern(SOFT_BREAK_MARKER)}, '<br>');
    }
`
