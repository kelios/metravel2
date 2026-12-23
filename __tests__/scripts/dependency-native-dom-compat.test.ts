/** @jest-environment jsdom */

import type { TNode } from '@native-html/transient-render-engine';
import type { XmlAST } from 'react-native-svg';

// This integration test must use the actual package, not the global render mock.
jest.unmock('react-native-svg');

describe('security upgrade keeps upstream native HTML and SVG adapters compatible', () => {
  it('parses malformed UTF-16 through the actual JSDOM HTML adapter without aborting (GHSA-wp8c-jm64-5g84)', () => {
    const el = document.createElement('div');
    el.innerHTML = '<p>before\uDC00\uDC00after</p>';
    expect(el.querySelector('p')?.textContent).toContain('before');
    expect(el.querySelector('p')?.textContent).toContain('after');
    expect(el.innerHTML).toContain('after');
  });

  it('runs the actual transient renderer against nested formatting, entities and ignored scripts', () => {
    const { TRenderEngine } = jest.requireActual<typeof import('@native-html/transient-render-engine')>('@native-html/transient-render-engine');
    const engine = new TRenderEngine({ ignoredDomTags: ['script'] });
    const tree = engine.buildTTree('<p class="lead">Text &amp; привет <strong>bold</strong><a href="https://example.com">Link</a><script>hidden</script></p><img src="https://example.com/a.png"/>');
    const collect = (node: TNode): TNode[] => [node, ...(node.children || []).flatMap(collect)];
    const nodeData = (node: TNode) => 'data' in node ? node.data : undefined;
    const nodes = collect(tree);
    expect(nodes.find(node => node.tagName === 'p')?.classes).toContain('lead');
    expect(nodes.find(node => node.tagName === 'a')?.attributes.href).toBe('https://example.com');
    expect(nodes.find(node => node.tagName === 'img')?.attributes.src).toBe('https://example.com/a.png');
    expect(nodes.map(nodeData).filter(Boolean).join(' ')).toContain('Text & привет');
    expect(nodes.some(node => node.tagName === 'script' || String(nodeData(node)).includes('hidden'))).toBe(false);
  });

  it('uses the real react-native-svg XML CSS adapter with descendant, class and id selectors', () => {
    const { parse } = jest.requireActual<Pick<typeof import('react-native-svg'), 'parse'>>('react-native-svg/lib/commonjs/xml');
    const { inlineStyles } = jest.requireActual<Pick<typeof import('react-native-svg/css'), 'inlineStyles'>>('react-native-svg/lib/commonjs/css/css');
    const styles: Record<string, unknown> = {};
    const ast = parse('<svg xmlns="http://www.w3.org/2000/svg"><style>g .paint { fill: red; } #selected { stroke: blue; }</style><g><rect id="selected" class="paint" width="10" height="10"/><circle id="other" class="paint" style="fill: green"/></g></svg>', (root: XmlAST) => {
      inlineStyles(root);
      const collect = (node: XmlAST | string): void => {
        if (typeof node !== 'object' || node == null) return;
        const id = node.props?.id;
        if (typeof id === 'string' && id) styles[id] = node.props.style;
        (node.children || []).forEach(collect);
      };
      collect(root);
      return root;
    });
    expect(ast).toBeTruthy();
    expect(styles.selected).toMatchObject({ fill: 'red', stroke: 'blue' });
    expect(styles.other).toMatchObject({ fill: 'green' });
  });
});
