import { useCallback, useContext, useMemo, useRef, type Ref } from 'react'
import { ScrollView, StyleSheet, TextInput, View, type ScrollViewInstance, type ScrollViewProps, type ViewInstance } from 'react-native'

import { useKeyboardFieldReveal } from '@/hooks/useKeyboardFieldReveal'
import { KeyboardFormContext, type KeyboardFieldGroupProps, type KeyboardFormContextValue, type KeyboardFormScroll } from './keyboardFormContext'

/** For an editor whose focus React Native does not see (a WebView). */
export const useKeyboardFormScroll = (): KeyboardFormScroll | null => useContext(KeyboardFormContext)

const numeric = (value: unknown): number | undefined => (typeof value === 'number' ? value : undefined)

/**
 * The form's `ScrollView`, the only owner of scrolling to the focused field (#5517). Inside a
 * `KeyboardAvoidingContainer` it only scrolls; on its own it also reserves the keyboard.
 */
export default function KeyboardFormScrollView({
  ref, contentContainerStyle, onScroll, onLayout, onContentSizeChange,
  onTouchStart, onScrollBeginDrag, onFocus, onBlur, children, ...props
}: ScrollViewProps & { ref?: Ref<ScrollViewInstance> }) {
  const { focusGroup, releaseGroup, keyboardOverlap, scrollProps } = useKeyboardFieldReveal()
  const innerRef = scrollProps.ref
  const claimed = useRef(false)

  const attach = useCallback((node: ScrollViewInstance | null) => {
    if (innerRef) innerRef.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [innerRef, ref])

  const context = useMemo<KeyboardFormContextValue>(() => ({
    focusGroup,
    releaseGroup,
    // The innermost group hears the focus first; the scroll view hears it last.
    claim: (node, options) => {
      if (claimed.current) return
      claimed.current = true
      focusGroup(node, options)
    },
  }), [focusGroup, releaseGroup])

  const padding = useMemo(() => {
    if (keyboardOverlap <= 0) return null
    const own = StyleSheet.flatten(contentContainerStyle) ?? {}
    const base = numeric(own.paddingBottom) ?? numeric(own.paddingVertical) ?? numeric(own.padding) ?? 0
    return { paddingBottom: base + keyboardOverlap }
  }, [contentContainerStyle, keyboardOverlap])

  return (
    <KeyboardFormContext.Provider value={context}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        {...props}
        ref={attach}
        contentContainerStyle={[contentContainerStyle, padding]}
        scrollEventThrottle={16}
        onScroll={(event) => { scrollProps.onScroll?.(event); onScroll?.(event) }}
        onLayout={(event) => { scrollProps.onLayout?.(event); onLayout?.(event) }}
        onTouchStart={(event) => { scrollProps.onTouchStart?.(event); onTouchStart?.(event) }}
        onScrollBeginDrag={(event) => { scrollProps.onScrollBeginDrag?.(); onScrollBeginDrag?.(event) }}
        onContentSizeChange={(width, height) => {
          scrollProps.onContentSizeChange?.(width, height)
          onContentSizeChange?.(width, height)
        }}
        onFocus={(event) => {
          const input = TextInput.State.currentlyFocusedInput()
          if (!claimed.current && input) focusGroup(input as unknown as ViewInstance)
          claimed.current = false
          onFocus?.(event)
        }}
        onBlur={(event) => {
          if (!TextInput.State.currentlyFocusedInput()) focusGroup(null)
          onBlur?.(event)
        }}
      >
        {children}
      </ScrollView>
    </KeyboardFormContext.Provider>
  )
}

/** A field with its label, hint and error: they are shown above the keyboard together. */
export function KeyboardFieldGroup({ align, ref, onFocus, ...props }: KeyboardFieldGroupProps) {
  const scroll = useContext(KeyboardFormContext)
  const group = useRef<ViewInstance>(null)
  const attach = useCallback((node: ViewInstance | null) => {
    group.current = node
    if (typeof ref === 'function') ref(node)
    else if (ref) ref.current = node
  }, [ref])
  return (
    <View
      {...props}
      ref={attach}
      collapsable={false}
      onFocus={(event) => {
        if (TextInput.State.currentlyFocusedInput()) scroll?.claim(group.current, { align })
        onFocus?.(event)
      }}
    />
  )
}
