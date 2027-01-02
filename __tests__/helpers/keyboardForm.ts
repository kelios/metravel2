import type { TestInstance } from 'test-renderer'

const closest = (node: TestInstance, matches: (parent: TestInstance) => boolean): TestInstance | null => {
  let parent = node.parent
  while (parent && !matches(parent)) parent = parent.parent
  return parent
}

/** What the form scrolls into view for this field: the nearest `KeyboardFieldGroup` around it. */
export function keyboardGroupOf(field: TestInstance): TestInstance {
  const group = closest(field, (node) => node.props.collapsable === false && Boolean(node.props.onFocus))
  if (!group) throw new Error('the field stands in no KeyboardFieldGroup')
  return group
}

/**
 * The shared `KeyboardFormScrollView` around the field. It is the only scroll view that listens
 * to the focus of its fields; a plain `ScrollView` has no `onFocus`.
 */
export function keyboardScrollOf(field: TestInstance): TestInstance {
  const scroll = closest(field, (node) => node.type === 'RCTScrollView')
  if (!scroll?.props.onFocus) throw new Error('the field stands in no KeyboardFormScrollView')
  return scroll
}
