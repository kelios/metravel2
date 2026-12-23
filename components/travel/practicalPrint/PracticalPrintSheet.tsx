import React, { useLayoutEffect, useRef, useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { Travel } from '@/types/types'
import { useThemedColors } from '@/hooks/useTheme'
import { translate as t } from '@/i18n'
import { useLocaleRevision } from '@/i18n/useLocaleRevision'
import { beginPrint, type PrintSession } from '@/utils/printHtml'
import { buildPracticalMemo, renderPracticalMemoHtml, selectPracticalMemo, type MemoEntry, type PracticalMemo } from './practicalPrintModel'

export default function PracticalPrintSheet({ travel, onClose }: { travel: Travel; onClose: () => void }) {
  const locale = useLocaleRevision()
  const memo = buildPracticalMemo(travel)
  // Exact visible source fingerprint rather than an optional revision date.
  // A reordered/refreshed row or changed UI language must never inherit an
  // index-based choice or a previously approved preview.
  return <PracticalPrintSelection key={JSON.stringify([travel.id, locale, memo])} memo={memo} onClose={onClose} />
}

function PracticalPrintSelection({ memo, onClose }: { memo: PracticalMemo | null; onClose: () => void }) {
  const colors = useThemedColors()
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set())
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const activePrint = useRef<PrintSession | null>(null)
  useLayoutEffect(() => () => {
    const session = activePrint.current
    activePrint.current = null
    session?.cancel()
  }, [])
  const chosen = memo && selectPracticalMemo(memo, selected)
  const hasSelection = Boolean(chosen && (chosen.points.length || chosen.facts.length))
  const toggle = (key: string) => {
    setSelected(current => {
      const next = new Set(current)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  const print = async () => {
    if (!chosen || !hasSelection || !preview || activePrint.current) return
    // Reserve the web popup synchronously in the explicit click; on native
    // the session can cancel before the async render reaches the system sheet.
    let session: PrintSession
    try {
      session = beginPrint()
    } catch {
      setFailed(true)
      return
    }
    activePrint.current = session
    setBusy(true)
    setFailed(false)
    try {
      const result = await session.print(renderPracticalMemoHtml(chosen), { title: chosen.title })
      if (activePrint.current === session && result === 'unavailable') setFailed(true)
    } catch {
      if (activePrint.current === session) setFailed(true)
      session.cancel()
    } finally {
      if (activePrint.current === session) {
        activePrint.current = null
        setBusy(false)
      }
    }
  }
  const labels = {
    title: t('travel:practicalPrint.title'),
    preview: t('travel:practicalPrint.preview'),
    source: t('travel:practicalPrint.source'),
    unknownLanguage: t('travel:practicalPrint.unknownLanguage'),
    choose: t('travel:practicalPrint.choose'),
    points: t('travel:practicalPrint.points'),
    facts: t('travel:practicalPrint.facts'),
    noSelectedFacts: t('travel:practicalPrint.noSelectedFacts'),
    noFacts: t('travel:practicalPrint.noFacts'),
    note: t('travel:practicalPrint.note'),
    unavailable: t('travel:practicalPrint.unavailable'),
    failed: t('travel:practicalPrint.failed'),
    close: t('travel:practicalPrint.close'),
    edit: t('travel:practicalPrint.edit'),
    print: t('travel:practicalPrint.print'),
  }
  const label = (name: keyof typeof labels) => labels[name]
  const renderRows = (rows: MemoEntry[]) => rows.map(row => {
    const checked = selected.has(row.key)
    const content = <View style={styles.rowText}><Text style={[styles.bold, { color: colors.text }]}>{row.label}</Text>
      {row.detail ? <Text style={{ color: colors.textSecondary }}>{row.detail}</Text> : null}</View>
    return preview ? <View key={row.key} style={styles.row}><Text style={{ color: colors.text }}>□</Text>{content}</View> :
      <Pressable key={row.key} accessibilityRole="checkbox" accessibilityState={{ checked }}
        accessibilityLabel={row.detail ? row.label + ', ' + row.detail : row.label} onPress={() => toggle(row.key)}
        style={[styles.row, { borderBottomColor: colors.border }]}>
        <Text style={{ color: colors.text }}>{checked ? '☑' : '□'}</Text>{content}
      </Pressable>
  })
  const action = (name: keyof typeof labels, handler: () => void, disabled = false) => (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={handler}
      style={[styles.action, { borderColor: colors.border, opacity: disabled ? 0.5 : 1 }]}>
      <Text style={[styles.bold, { color: colors.primaryText }]}>{label(name)}</Text>
    </Pressable>
  )
  const shown = preview ? chosen : memo
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} accessibilityLabel={label('title')}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: colors.surface }]}>
          <View style={styles.header}>
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{label(preview ? 'preview' : 'title')}</Text>
            {action('close', onClose)}
          </View>
          <ScrollView style={styles.scroll}>
            {memo && shown ? <>
              <Text style={[styles.bold, { color: colors.text }]}>{memo.title}</Text>
              <Text selectable style={{ color: colors.textSecondary }}>{label('source')}: {memo.source}</Text>
              {!memo.contentLocale ? <Text style={{ color: colors.textSecondary }}>{label('unknownLanguage')}</Text> : null}
              {!preview ? <Text style={{ color: colors.textSecondary }}>{label('choose')}</Text> : null}
              {shown.points.length ? <><Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{label('points')}</Text>{renderRows(shown.points)}</> : null}
              {shown.facts.length ? <><Text accessibilityRole="header" style={[styles.heading, { color: colors.text }]}>{label('facts')}</Text>{renderRows(shown.facts)}</> :
                <Text style={{ color: colors.textSecondary }}>{label(preview ? 'noSelectedFacts' : 'noFacts')}</Text>}
              <Text style={{ color: colors.textSecondary }}>{label('note')}</Text>
            </> : <Text style={{ color: colors.text }}>{label('unavailable')}</Text>}
            {failed ? <Text accessibilityRole="alert" style={{ color: colors.text }}>{label('failed')}</Text> : null}
          </ScrollView>
          <View style={styles.footer}>
            {preview ? <>{action('edit', () => { setPreview(false); setFailed(false) }, busy)}{action('print', () => { void print() }, busy || !hasSelection)}</> :
              action('preview', () => setPreview(true), !hasSelection)}
          </View>
        </View>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  sheet: { width: '100%', maxWidth: 620, maxHeight: '90%', borderRadius: 12, padding: 16 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heading: { fontSize: 17, fontWeight: '700', marginVertical: 8, flexShrink: 1 },
  bold: { fontWeight: '600' },
  scroll: { flexShrink: 1, marginVertical: 8 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  rowText: { flex: 1, minWidth: 0 },
  action: { minHeight: 44, padding: 10, borderWidth: 1, borderRadius: 8, justifyContent: 'center', flexShrink: 1 },
  footer: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' },
})
