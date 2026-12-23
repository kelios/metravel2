import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native'

import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import ImageCardMedia from '@/components/ui/ImageCardMedia'
import { SelectionGroup } from '@/components/ui/SelectionGroup'
import { Body, Heading } from '@/components/ui/Typography'
import { useThemedColors } from '@/hooks/useTheme'
import { DESIGN_TOKENS } from '@/constants/designSystem'
import { formatInteger } from '@/i18n'
import { resolveSupportedLocale } from '@/i18n/config'
import { useTranslation } from '@/i18n/LocaleProvider'
import { regionDisplayName } from '@/utils/countryDisplayName'
import { formatFileSize } from '@/utils/fileSize'
import { gameMediaLocation } from '@/utils/games/gameMediaLocation'
import { downloadBlobOnWeb } from '@/utils/downloadUrlOnWeb'
import { PRINT_PACK_MAX_ITEMS, PRINT_PACK_TIMEOUT_MS, assertPrintPackActive, printPackItem, type PrintPackItem } from './printPackSelection'
import { searchInputAccessibilityProps } from '@/utils/webProps'
import GameCardLink, { GameKindTile, useGameCardDescription } from './GameCardLink'
import { gameActivityHref, gameManifestPdfHref } from './gameActivityHref'
import { gameActivityConditionParts, gameActivityTitle } from './gameActivityText'
import type { GameActivity } from './gameActivity'
import { gameCoverMedia } from './gameCoverMedia'
import { parseWorksheetPayload } from './gameWorksheet'
import {
  filterPrintActivities, getPrintAgeKey, groupPrintActivities, printAgeOptions, printKnownSheetCount, printSheetPreview, printVariantIsHalf,
  type PrintGroup,
} from './printCatalogModel'

const { spacing, radii } = DESIGN_TOKENS

function ageLabel(activity: GameActivity, noAge: string): string {
  return gameActivityConditionParts(activity).find(part => part.kind === 'age')?.text ?? noAge
}

type PackControls = { selected: readonly string[]; busy: boolean; toggle: (item: PrintPackItem) => void }

function PrintVariant({ activity, pack }: { activity: GameActivity; pack?: PackControls }) {
  const { t } = useTranslation()
  const [previewOpen, setPreviewOpen] = useState(false)
  const label = gameActivityTitle(activity)
  const cover = gameCoverMedia(activity)
  const preview = printSheetPreview(activity)
  const pdf = Platform.OS === 'web' ? gameManifestPdfHref(activity) : null
  const href = pdf ?? gameActivityHref(activity, { source: 'catalog' })
  const worksheet = activity.kind === 'worksheet' ? parseWorksheetPayload(activity) : null
  const sheetCount = printKnownSheetCount(activity)
  const facts = [
    `${t('gamesStatic:pdfShort')} · ${ageLabel(activity, t('gamesStatic:printNoAge'))}`,
    sheetCount !== null ? t('gamesStatic:printKnownSheets', { count: formatInteger(sheetCount) }) : null,
    worksheet ? `A4: ${t('gamesStatic:worksheetPageCount', { count: formatInteger(activity.printPages ?? worksheet.printVariants.a4.pageCount) })} · A5: ${t('gamesStatic:worksheetPageCount', { count: formatInteger(worksheet.printVariants.a5.pageCount) })}` : null,
    activity.printPages !== undefined && !worksheet ? t('gamesStatic:worksheetPageCount', { count: formatInteger(activity.printPages) }) : null,
    activity.printBytes !== undefined ? t('gamesStatic:printVerifiedSize', { size: formatFileSize(activity.printBytes) }) : null,
    activity.printBytes !== undefined && !worksheet ? t('gamesStatic:printUnknownPaper') : null,
    activity.printBytes === undefined ? t(worksheet ? 'gamesStatic:printUnknownBytes' : 'gamesStatic:printUnknownMetadata') : null,
    cover.generated ? t('gamesStatic:slotGeneratedCover') : null,
  ]
  const { description, idOf } = useGameCardDescription(facts)
  const item = pack && printPackItem(activity)
  const checked = Boolean(item && pack?.selected.includes(item.key))
  const disabled = Boolean(pack?.busy || (!checked && pack && pack.selected.length >= PRINT_PACK_MAX_ITEMS))
  return (
    <View style={styles.stack}>
      <GameCardLink href={href} documentLink={Boolean(pdf)} description={description}
        accessibilityLabel={pdf ? t('gamesStatic:deckAction', { action: t('gamesStatic:pdfShort'), deck: label.text }) : label.text}>
        <GameKindTile kind={activity.kind} cover={cover} />
        <View style={styles.cardText}>
          <Body variant="strong" lang={label.lang}>{label.text}</Body>
          {facts.map((fact, index) => fact && <Body key={index} nativeID={idOf(index)} variant="small" muted>{fact}</Body>)}
        </View>
      </GameCardLink>
      {pack && item && <Pressable accessibilityRole="checkbox" accessibilityState={{checked,disabled}}
        accessibilityLabel={t('gamesStatic:printPackChoose', {title:item.title})}
        disabled={disabled} onPress={() => pack.toggle(item)} style={styles.checkbox}>
        <Body variant="small">{checked ? '☑' : '☐'} {t('gamesStatic:printPackChoose', {title:item.title})}</Body>
      </Pressable>}
      {preview && <Button variant="ghost" size="sm" expanded={previewOpen}
        label={t(previewOpen ? 'gamesStatic:printClosePreview' : 'gamesStatic:printOpenPreview')}
        accessibilityLabel={t(previewOpen ? 'gamesStatic:printClosePreviewFor' : 'gamesStatic:printOpenPreviewFor', { title: label.text })}
        onPress={() => setPreviewOpen(previous => !previous)} />}
      {previewOpen && preview && <ImageCardMedia
        src={gameMediaLocation(preview)} alt={t('gamesStatic:printPreviewAlt', { title: label.text })}
        width="100%" height={340} fit="contain" loading="eager" />}
    </View>
  )
}

function PrintPlace({ group, pack }: { group: PrintGroup; pack?: PackControls }) {
  const { t } = useTranslation()
  const colors = useThemedColors()
  const [expanded, setExpanded] = useState(false)
  if (group.variants.length === 1) return <PrintVariant activity={group.variants[0]} pack={pack} />
  const choices = group.variants.map(activity => printVariantIsHalf(activity)
    ? t('gamesStatic:printCompleteHalf') : ageLabel(activity, t('gamesStatic:printNoAge')))
  return (
    <View style={[styles.place, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Heading level={2} lang={group.lang}>{group.title}</Heading>
      <Body muted variant="small">{choices.join(' · ')}</Body>
      <Button variant="ghost" size="sm" expanded={expanded}
        accessibilityLabel={t(expanded ? 'gamesStatic:printHideVariantsFor' : 'gamesStatic:printShowVariantsFor', { title: group.title })}
        label={t(expanded ? 'gamesStatic:printHideVariants' : 'gamesStatic:printShowVariants')}
        onPress={() => setExpanded(previous => !previous)} />
      {expanded && group.variants.map(activity => <PrintVariant key={activity.id} activity={activity} pack={pack} />)}
    </View>
  )
}

/** Filters the complete already-loaded print rubric, without inventing metadata
 * or sending a request per card. No filter or disclosure changes the URL. */
export default function GamePrintCatalog({ activities }: { activities: readonly GameActivity[] }) {
  const { t, i18n } = useTranslation()
  const colors = useThemedColors()
  const locale = resolveSupportedLocale([i18n.resolvedLanguage ?? i18n.language])
  const ageId = useId()
  const countryId = useId()
  const [age, setAge] = useState('all')
  const [country, setCountry] = useState('all')
  const [search, setSearch] = useState('')
  const [selection, setSelection] = useState<{locale:string; keys:string[]}>({locale,keys:[]})
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<'error'|'cancelled'|'done'|null>(null)
  const running = useRef<{controller:AbortController; cancelled:boolean}|null>(null)
  const mounted = useRef(false)
  const available = useMemo(() => new Map(activities.flatMap(activity => {
    const item = printPackItem(activity)
    return item ? [[item.key,item] as const] : []
  })), [activities])
  const selected = selection.locale === locale ? selection.keys.filter(key => available.has(key)) : []
  const identity = JSON.stringify([locale,selected])
  const currentIdentity = useRef(identity)
  useLayoutEffect(() => {
    mounted.current = true
    return () => {mounted.current = false;running.current?.controller.abort()}
  }, [])
  useLayoutEffect(() => {
    currentIdentity.current = identity
    return () => {running.current?.controller.abort()}
  }, [identity])
  useEffect(() => {
    // Drop stale edition/file/locale selections, rather than silently replacing material.
    setSelection(previous => {
      const keys = previous.locale === locale ? previous.keys.filter(key => available.has(key)) : []
      return previous.locale === locale && keys.length === previous.keys.length ? previous : {locale,keys}
    })
  }, [available,locale])
  useEffect(() => {setMessage(null)},[identity])
  function toggle(item: PrintPackItem) {
    if (busy) return
    setSelection(() => ({locale, keys: selected.includes(item.key)
      ? selected.filter(key => key !== item.key)
      : selected.length < PRINT_PACK_MAX_ITEMS ? [...selected,item.key] : selected}))
  }
  async function generate() {
    if (running.current || selected.length < 2) return
    const controller = new AbortController()
    const job = {controller,cancelled:false}
    const deadline = performance.now() + PRINT_PACK_TIMEOUT_MS
    running.current = job
    setBusy(true)
    setMessage(null)
    const timeout = setTimeout(() => controller.abort(),PRINT_PACK_TIMEOUT_MS)
    const isCurrent = () => mounted.current && running.current === job && currentIdentity.current === identity
    try {
      const items = selected.flatMap(key => available.get(key) ?? [])
      const {buildPrintPack} = await import('@/services/games/printPack')
      assertPrintPackActive(controller.signal, deadline)
      const bytes = await buildPrintPack(items,t('gamesStatic:printPackToc'),locale,controller.signal,deadline)
      assertPrintPackActive(controller.signal, deadline)
      const blob = new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
      // PDF parsing/copy/serialization can occupy the main thread. Let queued
      // Cancel, timeout and navigation tasks run before any download side effect.
      await new Promise<void>(resolve => setTimeout(resolve,0))
      if (!isCurrent()) return
      assertPrintPackActive(controller.signal, deadline)
      if (!downloadBlobOnWeb(blob,`metravel-print-${locale}.pdf`)) throw new Error('Download unavailable')
      setMessage('done')
    } catch {
      if (isCurrent() && !job.cancelled) setMessage('error')
    } finally {
      clearTimeout(timeout)
      if (running.current === job) {
        running.current = null
        if (mounted.current) setBusy(false)
      }
    }
  }
  function cancel() {
    const job = running.current
    if (!job) return
    job.cancelled = true
    job.controller.abort()
    // Keep ownership and the retry button disabled until the worker settles.
    setMessage('cancelled')
  }
  const pack = Platform.OS === 'web' ? {selected,busy,toggle} : undefined
  const ages = [{value:'all',label: t('gamesStatic:printAllAges')}, ...printAgeOptions(activities).map(activity => ({
    value: getPrintAgeKey(activity), label: ageLabel(activity, t('gamesStatic:printNoAge')),
  }))]
  const countryCodes = [...new Set(activities.flatMap(activity => activity.countryCodes))].sort()
  const countries = [
    {value:'all',label:t('gamesStatic:printAllCountries')},
    ...countryCodes.map(code => ({value:code,label:regionDisplayName(code,locale) ?? code})),
    ...(activities.some(activity => !activity.countryCodes.length) ? [{value:'unknown',label:t('gamesStatic:printNoCountry')}] : []),
  ]
  const visible = useMemo(() => filterPrintActivities(activities,{age,country,search}), [activities,age,country,search])
  const groups = useMemo(() => groupPrintActivities(visible), [visible])
  if (!activities.length) return null
  return (
    <View style={styles.stack}>
      {pack ? <View style={[styles.place,{borderColor:colors.border,backgroundColor:colors.surface}]}>
        <Heading level={2}>{t('gamesStatic:printPackTitle')}</Heading>
        <Body variant="small">{t('gamesStatic:printPackHelp')}</Body>
        <Body aria-live="polite">{t('gamesStatic:printPackCount',{count:formatInteger(selected.length)})}</Body>
        {selected.map(key => <Body key={key} variant="small">{available.get(key)?.title}</Body>)}
        <ButtonGroup>
          <Button label={t('gamesStatic:printPackGenerate')} disabled={busy || selected.length < 2} onPress={generate}/>
          {busy ? <Button variant="ghost" label={t('gamesStatic:printPackCancel')} disabled={message === 'cancelled'} onPress={cancel}/>
            : selected.length > 0 && <Button variant="ghost" label={t('gamesStatic:printPackClear')} onPress={() => setSelection({locale,keys:[]})}/>}
        </ButtonGroup>
        {busy && message !== 'cancelled' && <Body aria-live="polite">{t('gamesStatic:printPackWorking')}</Body>}
        {message && <Body aria-live="polite">{t(message === 'error' ? 'gamesStatic:printPackError' : message === 'cancelled' ? 'gamesStatic:printPackCancelled' : 'gamesStatic:printPackDone')}</Body>}
      </View> : <Body muted variant="small">{t('gamesStatic:printPackWebOnly')}</Body>}
      <TextInput value={search} onChangeText={setSearch}
        {...searchInputAccessibilityProps()} accessibilityLabel={t('gamesStatic:printPlaceSearch')}
        placeholder={t('gamesStatic:printPlaceSearch')} placeholderTextColor={colors.textMuted}
        style={[styles.search,{borderColor:colors.border, color:colors.text, backgroundColor:colors.surface}]} />
      <Body nativeID={ageId} variant="strong">{t('gamesStatic:printAgeFilter')}</Body>
      <SelectionGroup options={ages} value={age} onChange={setAge} webLabelledBy={ageId} />
      <Body nativeID={countryId} variant="strong">{t('gamesStatic:printCountryFilter')}</Body>
      <SelectionGroup options={countries} value={country} onChange={setCountry} webLabelledBy={countryId} />
      {activities.some(activity => !activity.countryCodes.length) && <Body muted variant="small">{t('gamesStatic:printCountryNotice')}</Body>}
      {(age !== 'all' || country !== 'all' || search.length > 0) && <Button variant="ghost" size="sm"
        label={t('gamesStatic:printResetFilters')} onPress={() => {setAge('all');setCountry('all');setSearch('')}} />}
      <Body muted aria-live="polite">{t('gamesStatic:printResultCount', { count: formatInteger(visible.length) })}</Body>
      {!visible.length && <Body muted>{t('gamesStatic:printNoMatches')}</Body>}
      {groups.map(group => <PrintPlace key={group.key} group={group} pack={pack}/>)}
    </View>
  )
}

const styles = StyleSheet.create({
  stack: {gap: spacing.sm},
  place: {gap: spacing.sm,padding:spacing.md,borderRadius:radii.lg,borderWidth:1},
  cardText: {flex:1,minWidth:0,gap:spacing.xxs},
  checkbox: {minHeight:44,justifyContent:'center',paddingHorizontal:spacing.sm},
  search: {minHeight:44,borderWidth:1,borderRadius:radii.md,paddingHorizontal:spacing.md},
})
