import { serializeForInlineScript } from '@/utils/webViewBridge'
import { ARTICLE_BLOCK_TAG, SOFT_BREAK_CLASS } from './articleEditorQuillStructure'

/**
 * The rules of `articleEditorQuillStructure.ts` as source for the WebView page: Hermes cannot
 * serialize the functions themselves. The class and the block list are shared, and
 * `articleEditorNativeRuntime.test.ts` compares both editors on the same articles.
 */
export const NATIVE_ARTICLE_STRUCTURE_SCRIPT = `
    var SOFT_BREAK_CLASS = ${serializeForInlineScript(SOFT_BREAK_CLASS)};
    var articleBlockTag = new RegExp(${serializeForInlineScript(ARTICLE_BLOCK_TAG.source)});

    function registerSoftBreak(Quill) {
      try {
        var Parchment = Quill.import('parchment');
        class SoftBreak extends Parchment.EmbedBlot {
          static create() {
            var node = document.createElement('br');
            node.className = SOFT_BREAK_CLASS;
            return node;
          }
          static value() { return true; }
          html() { return '<br>'; }
        }
        SoftBreak.blotName = 'softbreak';
        SoftBreak.tagName = 'BR';
        SoftBreak.className = SOFT_BREAK_CLASS;
        Quill.register(SoftBreak, true);
        return Quill.import('formats/softbreak') === SoftBreak;
      } catch (e) {
        return false;
      }
    }

    function isBlankNode(node) {
      return node.nodeType === 3 && !node.textContent.replace(/\\uFEFF/g, '').trim();
    }

    function breakNeighbour(br, direction) {
      var node = br[direction];
      while (node && (node.nodeName === 'BR' || isBlankNode(node))) node = node[direction];
      return node;
    }

    function isStructuralBreak(br) {
      var parent = br.parentElement;
      if (!parent || br.closest('pre')) return true;
      var siblings = Array.from(parent.childNodes).filter(function(node) { return node !== br && !isBlankNode(node); });
      if (siblings.length === 0) return articleBlockTag.test(parent.nodeName);
      var neighbour = breakNeighbour(br, 'nextSibling') || breakNeighbour(br, 'previousSibling');
      return Boolean(neighbour) && articleBlockTag.test(neighbour.nodeName);
    }

    // Quill keeps its own empty line after a last heading, list, quote, code, table or video. It is where a
    // photo, an anchor or new text goes, but it is not part of the article until something is written there.
    var workingLine = null;

    function isBlankLine(node) {
      return Boolean(node) && /^(P|DIV)$/.test(node.nodeName) && !node.querySelector(':not(br)') && !node.textContent.replace(/\\uFEFF/g, '').trim();
    }

    function rememberWorkingLine(root, html) {
      var last = root.lastElementChild;
      workingLine = null;
      if (!isBlankLine(last) || last === root.firstElementChild) return;
      var source = document.createElement('template');
      source.innerHTML = html;
      if (!isBlankLine(source.content.lastElementChild)) workingLine = last;
    }

    function hasUnusedWorkingLine(root) {
      return Boolean(workingLine) && workingLine === root.lastElementChild && workingLine !== root.firstElementChild && isBlankLine(workingLine);
    }

    function restoreInlineBreaks(html) {
      return html.replace(new RegExp('<br\\\\b[^>]*\\\\b' + SOFT_BREAK_CLASS + '\\\\b[^>]*>', 'gi'), '<br>');
    }
`
