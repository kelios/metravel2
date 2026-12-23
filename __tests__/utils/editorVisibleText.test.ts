import { extractEditorText, getEditorVisibleTextLength } from '@/utils/editorVisibleText';
import { validateDescription } from '@/utils/formValidation';
import { validateField } from '@/utils/travelWizardValidation';
import { getNoteTextLength, noteHtmlToText } from '@/utils/travelNote';

describe('shared visible article validation', () => {
  it.each([
    ['<p>&amp;'.concat('&amp;'.repeat(9), '</p>'), 10],
    ['&#65;'.repeat(10), 10],
    ['&#x1F600;'.repeat(10), 10],
    ['<p>&nbsp;</p><!--hidden--><script>hidden</script><style>hidden</style>', 0],
    ['<p>a</p><p><strong>b</strong>c</p>', 4],
    ['<p>a&#8203;b&#65279;c</p>', 3],
    ['&#38;lt;b&#38;gt;', 9],
    ['<p title="> hidden hidden">A<span>B</span></p><!--ignored--><script>hidden > text</script>', 2],
    ['<p>A</p><form><div>hidden</div><svg><text>hidden</text></svg></form><p>B</p>', 3],
    ['<p>A<input value="hidden"><svg/>B</p>', 2],
    ['&copy;&eacute;&NotEqualTilde;&alpha;', 5],
    ['&amp;#65;', 5],
    ['<span>&am</span><span>p;</span>', 5],
  ] as const)('counts decoded visible characters once: %s', (source, expected) => {
    expect(getEditorVisibleTextLength(source)).toBe(expected);
    expect(getNoteTextLength(source)).toBe(expected);
    expect(validateField('description', source, { content: 'html', minLength: 50, label: 'Story' }).characterCount).toBe(expected);
    expect(validateDescription(source)).not.toBeNull();
  });
  it('accepts 50 real characters across the same three validation paths', () => {
    const source = '<p>' + '&#65;'.repeat(25) + '&amp;'.repeat(25) + '</p>';
    expect(getNoteTextLength(source)).toBe(50);
    expect(validateDescription(source)).toBeNull();
    expect(validateField('description', source, { content: 'html', minLength: 50, label: 'Story' }).isValid).toBe(true);
  });
  it('preserves escaped literal markup and line boundaries in note editing', () => {
    expect(noteHtmlToText('<p>&lt;b&gt;&amp;</p><p>&#65;</p>')).toBe('<b>&\nA');
    expect(extractEditorText('<p>A<span>B</span></p>').trim()).toBe('AB');
  });
});
