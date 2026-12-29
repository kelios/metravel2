// Отчёт игрока о неточности в квесте (#1480) — общий диалог обращения с контекстом
// квеста: без названия и адреса отчёт «здесь неверная дата» неотличим от любого другого.
import QuestFeedbackDialog from './QuestFeedbackDialog'
import { buildCanonicalUrl } from '@/utils/seo'
import { translate as i18nT } from '@/i18n'

type Props = {
  visible: boolean
  onClose: () => void
  /** Название квеста — уходит в тело письма и показывается игроку в шапке формы. */
  questTitle: string
  questId?: string
  cityId?: string
  /** Сообщение об успешной отправке показывает вызывающий (тост визарда). */
  onSent?: () => void
}

export default function QuestInaccuracyReportModal({ visible, onClose, questTitle, questId, cityId, onSent }: Props) {
  const questUrl = questId ? buildCanonicalUrl(`/quests/${cityId ?? ''}/${questId}`) : '—'
  return (
    <QuestFeedbackDialog
      visible={visible}
      onClose={onClose}
      onSent={onSent}
      title={i18nT('quests:components.quests.QuestInaccuracyReportModal.title')}
      note={i18nT('quests:components.quests.QuestInaccuracyReportModal.questLine', { value1: questTitle })}
      messageLabel={i18nT('quests:components.quests.QuestInaccuracyReportModal.messagePlaceholder')}
      buildMessage={(message) =>
        `${i18nT('quests:components.quests.QuestInaccuracyReportModal.reportContext', { value1: questTitle, value2: questUrl })}\n\n${message}`}
      testIdPrefix="quest-inaccuracy-report"
    />
  )
}
