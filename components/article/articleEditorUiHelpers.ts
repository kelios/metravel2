
import { escapeHtml, normalizeAnchorId } from '@/utils/htmlUtils'
import { translate as i18nT } from '@/i18n'
import { showToast } from '@/utils/toast'


type HtmlSelection = { start: number; end: number }

type ToolbarAction = {
  name: 'rotate-ccw' | 'rotate-cw' | 'code' | 'minimize' | 'maximize' | 'delete' | 'image' | 'external-link' | 'bookmark'
  label: string
  onPress: () => void
}

export const buildArticleEditorToolbarActions = ({
  quillRef,
  toggleHtmlMode,
  showHtml,
  fullscreen,
  toggleFullscreen,
  clearFormattingPreservingEmbeds,
  openImagePicker,
  isWeb,
  openPreview,
  openAnchorModal,
  compact = false,
}: {
  quillRef: { current: any }
  toggleHtmlMode: () => void
  showHtml: boolean
  fullscreen: boolean
  toggleFullscreen: () => void
  clearFormattingPreservingEmbeds: () => void
  openImagePicker: () => void
  isWeb: boolean
  openPreview: () => void
  openAnchorModal: () => void
  compact?: boolean
}): ToolbarAction[] => {
  if (compact) {
    const actions: ToolbarAction[] = [
      {
        name: fullscreen ? 'minimize' : 'maximize',
        onPress: toggleFullscreen,
        label: fullscreen ? i18nT('shared:components.article.articleEditorUiHelpers.svernut_da962db5') : i18nT('shared:components.article.articleEditorUiHelpers.na_ves_ekran_7f0bfab2'),
      },
      {
        name: 'image',
        onPress: openImagePicker,
        label: i18nT('shared:components.article.articleEditorUiHelpers.izobrazhenie_a7123dea'),
      },
    ]

    if (showHtml) {
      actions.unshift({
        name: 'code',
        onPress: toggleHtmlMode,
        label: i18nT('shared:components.article.articleEditorUiHelpers.vizualno_eb1d89cc'),
      })
    }

    return actions
  }

  const actions: ToolbarAction[] = [
    {
      name: 'rotate-ccw',
      onPress: () => quillRef.current?.getEditor().history.undo(),
      label: i18nT('shared:components.article.articleEditorUiHelpers.otmenit_poslednee_deystvie_0195723d'),
    },
    {
      name: 'rotate-cw',
      onPress: () => quillRef.current?.getEditor().history.redo(),
      label: i18nT('shared:components.article.articleEditorUiHelpers.povtorit_deystvie_198fd1da'),
    },
    {
      name: 'code',
      onPress: toggleHtmlMode,
      label: showHtml ? i18nT('shared:components.article.articleEditorUiHelpers.skryt_html_kod_4232e09c') : i18nT('shared:components.article.articleEditorUiHelpers.pokazat_html_kod_d7c4b2c8'),
    },
    {
      name: fullscreen ? 'minimize' : 'maximize',
      onPress: toggleFullscreen,
      label: fullscreen ? i18nT('shared:components.article.articleEditorUiHelpers.vyyti_iz_polnoekrannogo_rezhima_aad1f4e2') : i18nT('shared:components.article.articleEditorUiHelpers.pereyti_v_polnoekrannyy_rezhim_c0a207e4'),
    },
    {
      name: 'delete',
      onPress: clearFormattingPreservingEmbeds,
      label: i18nT('shared:components.article.articleEditorUiHelpers.ochistit_formatirovanie_2b4eecb3'),
    },
    {
      name: 'image',
      onPress: openImagePicker,
      label: i18nT('shared:components.article.articleEditorUiHelpers.vstavit_izobrazhenie_28818f8f'),
    },
  ]

  if (isWeb) {
    actions.push({
      name: 'external-link',
      onPress: openPreview,
      label: i18nT('shared:components.article.articleEditorUiHelpers.otkryt_prevyu_5ddef1e1'),
    })
  }

  actions.push({
    name: 'bookmark',
    onPress: openAnchorModal,
    label: i18nT('shared:components.article.articleEditorUiHelpers.vstavit_yakor_8649e9ae'),
  })

  return actions
}

export const insertHtmlAnchor = ({
  anchorValue,
  html,
  selection,
  setSelection,
  fireChange,
}: {
  anchorValue: string
  html: string
  selection: HtmlSelection
  setSelection: (selection: HtmlSelection) => void
  fireChange: (value: string) => void
}) => {
  const id = normalizeAnchorId(anchorValue)
  if (!id) {
    void showToast({
      type: 'info',
      text1: i18nT('shared:components.article.articleEditorUiHelpers.yakor_e4219338'),
      text2: i18nT('shared:components.article.articleEditorUiHelpers.vvedite_korrektnyy_identifikator_naprimer_da_095e84b3'),
      position: 'bottom',
    })
    return
  }

  const current = String(html ?? '')
  const sel = selection
  const start = Math.max(0, Math.min(sel.start ?? 0, current.length))
  const end = Math.max(0, Math.min(sel.end ?? 0, current.length))
  const from = Math.min(start, end)
  const to = Math.max(start, end)

  if (to > from) {
    const selected = current.slice(from, to)
    const wrapped = `<span id="${id}">${escapeHtml(selected)}</span>`
    const next = `${current.slice(0, from)}${wrapped}${current.slice(to)}`
    const caret = from + wrapped.length
    setSelection({ start: caret, end: caret })
    fireChange(next)
    return
  }

  const htmlSnippet = `<span id="${id}">[#${id}]</span>`
  const next = `${current.slice(0, from)}${htmlSnippet}${current.slice(from)}`
  const caret = from + htmlSnippet.length
  setSelection({ start: caret, end: caret })
  fireChange(next)
  return
}
