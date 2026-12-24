import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Platform, Text, TextInput, View } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import Button from '@/components/ui/Button'
import ButtonGroup from '@/components/ui/ButtonGroup'
import { BUTTON_MIN_TARGET } from '@/components/ui/buttonGroupLayout'
import { confirmAction } from '@/utils/confirmAction'
import { useThemedColors } from '@/hooks/useTheme'
import { useTranslation } from '@/i18n/LocaleProvider'
import { captureCatalogSession, makeCatalogPreset, MAX_PRESETS, parseCatalogPresets, type CatalogPreset } from './catalogPlanning'
import type { FilterState } from '../utils/listTravelTypes'

const PANEL_MARGIN_BOTTOM = 8

/** Место свёрнутой панели, пока стартовая проверка сессии не назвала владельца (#4304). */
export const catalogPresetsPlaceholder = (
  <View style={{ height: BUTTON_MIN_TARGET + PANEL_MARGIN_BOTTOM }} testID="catalog-presets-placeholder" />
)

/** Named presets are local to this device/identity. They do not subscribe or sync. */
export default function CatalogPresetsPanel({ owner, sessionKey, filter, search, onApply }: {
  owner: string | null; sessionKey: string | null; filter: FilterState; search: string; onApply: (preset: CatalogPreset) => void
}) {
  const colors = useThemedColors()
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [presets, setPresets] = useState<CatalogPreset[] | null>(null)
  const [name, setName] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<'generic' | 'conflict' | null>(null)
  const [busy, setBusy] = useState(false)
  const active = useRef(false)
  const lock = useRef(false)
  const removeConfirmation = useRef<AbortController | null>(null)
  const loadedRaw = useRef<string | null | undefined>(undefined)
  const actionEpoch = useRef(0)
  const loadEpoch = useRef(0)
  const [, refreshAction] = useState(0)
  const renderEpoch = actionEpoch.current
  const renderedRaw = loadedRaw.current
  const action = useMemo(() => ({ expanded, presets, renderedRaw, name, editing, filter, search, sessionKey, renderEpoch }),
    [expanded, presets, renderedRaw, name, editing, filter, search, sessionKey, renderEpoch])
  const committedAction = useRef<typeof action | null>(null)
  const typingAction = useRef<typeof action | null>(null)
  useLayoutEffect(() => {
    committedAction.current = action
    typingAction.current = null
    return () => {
      if (typingAction.current === action) typingAction.current = null
      if (committedAction.current === action) {
        committedAction.current = null
        removeConfirmation.current?.abort()
        removeConfirmation.current = null
      }
    }
  }, [action])
  const currentAction = () => active.current && committedAction.current === action && actionEpoch.current === renderEpoch
  const formCurrent = () => currentAction() && expanded && presets !== null && renderedRaw !== undefined && loadedRaw.current === renderedRaw
  const retireAction = useCallback(() => {
    actionEpoch.current++; committedAction.current = null; typingAction.current = null
    removeConfirmation.current?.abort(); removeConfirmation.current = null
  }, [])
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false; }
  }, [])
  useEffect(() => {
    if (!expanded) return
    const scope = captureCatalogSession(owner, sessionKey)
    if (!scope) return
    let live = true
    const loadId = ++loadEpoch.current
    retireAction(); refreshAction(value => value + 1)
    loadedRaw.current = undefined; setPresets(null); setError(null)
    void AsyncStorage.getItem(scope.key).then(raw => {
      if (live && active.current && loadEpoch.current === loadId && scope.isCurrent()) {
        const parsed = parseCatalogPresets(raw)
        if (parsed === null) setError('generic')
        else { loadedRaw.current = raw; setPresets(parsed); }
      }
    }).catch(() => {
      if (live && active.current && loadEpoch.current === loadId && scope.isCurrent()) setError('generic')
    })
    return () => { live = false; }
  }, [expanded, owner, sessionKey, retireAction])

  const write = async (next: CatalogPreset[]) => {
    const scope = captureCatalogSession(owner, sessionKey)
    if (!scope || !formCurrent() || lock.current) return
    lock.current = true; setBusy(true); setError(null)
    try {
      const expected = renderedRaw;
      const serialized = JSON.stringify({ version: 1, presets: next });
      const commit = async () => {
        if (!scope.isCurrent() || !formCurrent()) return;
        const latest = await AsyncStorage.getItem(scope.key);
        if (!scope.isCurrent() || !formCurrent()) return;
        if (latest !== expected) {
          // Never silently replace a stale list. Reopen to reload current data.
          retireAction(); setError('conflict'); setPresets(null); loadedRaw.current = undefined;
          return;
        }
        await AsyncStorage.setItem(scope.key, serialized);
        if (scope.isCurrent() && formCurrent()) {
          retireAction(); loadedRaw.current = serialized; setPresets(next); setName(''); setEditing(null);
        }
      };
      // All clients supporting this new key use the same lock where supported.
      // Otherwise the revision read is best-effort; do not claim atomicity.
      const locks = Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.locks : undefined;
      if (locks?.request) await locks.request(scope.key, commit);
      else await commit();
    } catch { if (scope.isCurrent() && formCurrent()) setError('generic'); }
    finally { lock.current = false; if (scope.isCurrent() && active.current) setBusy(false); }
  }
  const remove = async (preset: CatalogPreset) => {
    const scope = captureCatalogSession(owner, sessionKey)
    if (!scope || !presets || !formCurrent() || lock.current || removeConfirmation.current) return
    const request = new AbortController()
    removeConfirmation.current = request
    try {
      const confirmed = await confirmAction({
        title: t('homeStatic:catalogPlanning.remove'),
        message: t('homeStatic:catalogPlanning.removeConfirm', { name: preset.name }),
        confirmText: t('homeStatic:catalogPlanning.remove'),
        cancelText: t('homeStatic:catalogPlanning.cancel'),
        signal: request.signal,
      })
      // Native Alerts may still resolve after retirement. Recheck the exact
      // action/session and delegate to the same locked revision CAS as Save.
      if (!confirmed || request.signal.aborted || removeConfirmation.current !== request
        || !scope.isCurrent() || !formCurrent() || lock.current) return
      await write(presets.filter(p => p.id !== preset.id))
    } catch { if (scope.isCurrent() && formCurrent() && !request.signal.aborted) setError('generic') }
    finally { if (removeConfirmation.current === request) removeConfirmation.current = null }
  }
  const changeName = (value: string) => {
    if (!active.current || lock.current || !captureCatalogSession(owner, sessionKey)) return
    if (formCurrent()) {
      if (name === value) return
      retireAction()
      typingAction.current = action
      // A second event may restore the old text before React commits; the
      // explicit revision still installs a fresh action frame.
      refreshAction(revision => revision + 1)
    } else if (typingAction.current !== action || committedAction.current !== null
      || actionEpoch.current !== renderEpoch + 1 || loadedRaw.current !== renderedRaw) return
    // Same exact retired frame may accept consecutive text events only.
    // Save/apply/edit/remove cannot use it, even before React rerenders.
    setName(value)
  }
  const save = () => {
    if (!presets || !formCurrent() || lock.current) return
    const item = makeCatalogPreset(editing ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, name, filter, search)
    if (!item.name || presets.some(p => p.id !== item.id && p.name.toLowerCase() === item.name.toLowerCase())
      || (!editing && presets.length >= MAX_PRESETS)) { setError('generic'); return }
    void write(editing ? presets.map(p => p.id === editing ? item : p) : [...presets, item])
  }
  return <View style={{ gap: 6, marginBottom: PANEL_MARGIN_BOTTOM }}>
    <Button size="sm" variant="secondary" label={t('homeStatic:catalogPlanning.presets')} onPress={() => {
      if (!currentAction() || lock.current || !captureCatalogSession(owner, sessionKey)) return;
      retireAction(); loadEpoch.current++; loadedRaw.current = undefined; setPresets(null); setName(''); setEditing(null); setError(null);
      setExpanded(value => !value);
    }} disabled={busy} />
    {expanded && <>
      <Text style={{ color: colors.textMuted }}>{t('homeStatic:catalogPlanning.localOnly')}</Text>
      {presets && <>
        {presets.map(preset => <View key={preset.id} style={{ gap: 4 }}>
          <Text style={{ color: colors.text }}>{preset.name}</Text>
          <ButtonGroup style={{ gap: 4 }}>
            <Button size="sm" variant="ghost" label={t('homeStatic:catalogPlanning.apply')} accessibilityLabel={`${t('homeStatic:catalogPlanning.apply')}: ${preset.name}`}
              disabled={busy} onPress={() => { if (formCurrent() && !lock.current && captureCatalogSession(owner, sessionKey)) onApply(preset); }} />
            <Button size="sm" variant="ghost" label={t('homeStatic:catalogPlanning.edit')} accessibilityLabel={`${t('homeStatic:catalogPlanning.edit')}: ${preset.name}`}
              disabled={busy} onPress={() => { if (formCurrent() && !lock.current && captureCatalogSession(owner, sessionKey)) { onApply(preset); if (name !== preset.name || editing !== preset.id) { retireAction(); setName(preset.name); setEditing(preset.id); } } }} />
            <Button size="sm" variant="danger-outline" label={t('homeStatic:catalogPlanning.remove')} accessibilityLabel={`${t('homeStatic:catalogPlanning.remove')}: ${preset.name}`}
              disabled={busy} onPress={() => { void remove(preset); }} />
          </ButtonGroup>
        </View>)}
        <TextInput value={name} onChangeText={changeName} maxLength={60} editable={!busy} accessibilityLabel={t('homeStatic:catalogPlanning.presetName')}
          placeholder={t('homeStatic:catalogPlanning.presetName')} placeholderTextColor={colors.textMuted}
          style={{ color: colors.text, borderColor: colors.border, borderWidth: 1, borderRadius: 8, minHeight: 44, paddingHorizontal: 8 }} />
        <ButtonGroup style={{ gap: 6 }}>
          {editing && <Button size="sm" variant="ghost" label={t('homeStatic:catalogPlanning.cancel')} onPress={() => { if (formCurrent() && !lock.current) { retireAction(); setEditing(null); setName(''); } }} disabled={busy} />}
          <Button size="sm" label={t(editing ? 'homeStatic:catalogPlanning.update' : 'homeStatic:catalogPlanning.save')}
            onPress={save} disabled={busy || !name.trim() || (!editing && presets.length >= MAX_PRESETS)} />
        </ButtonGroup>
        {!editing && presets.length >= MAX_PRESETS && <Text style={{ color: colors.textMuted }}>{t('homeStatic:catalogPlanning.presetLimit', { count: MAX_PRESETS })}</Text>}
      </>}
      {!presets && !error && <Text style={{ color: colors.textMuted }}>{t('homeStatic:catalogPlanning.loading')}</Text>}
      {error && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{t(error === 'conflict' ? 'homeStatic:catalogPlanning.presetConflict' : 'homeStatic:catalogPlanning.presetError')}</Text>}
    </>}
  </View>
}
