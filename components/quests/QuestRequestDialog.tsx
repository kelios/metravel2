// «Попросить квест» (#5537): посетитель каталога не нашёл нужный город или тему и
// пишет, что хотел бы пройти. Грузится по нажатию — каталог формой не платит.
import { usePathname } from 'expo-router'

import QuestFeedbackDialog from './QuestFeedbackDialog'
import { queueAnalyticsEvent } from '@/utils/analytics'
import { showToastMessage } from '@/utils/toast'
import { translate as i18nT } from '@/i18n'

type Props = {
  visible: boolean
  onClose: () => void
  /** Что человек набрал в поиске каталога. */
  search: string
  /** Выбранные место и подборка словами. */
  filters: string
}

export default function QuestRequestDialog({ visible, onClose, search, filters }: Props) {
  const pathname = usePathname()
  const handleSent = () => {
    // Только факт: текст просьбы и e-mail остаются в письме.
    queueAnalyticsEvent('quest_request_sent')
    void showToastMessage({ text1: i18nT('quests:components.quests.QuestRequestDialog.sent'), type: 'success', visibilityTime: 4000 })
  }
  return (
    <QuestFeedbackDialog
      visible={visible}
      onClose={onClose}
      onSent={handleSent}
      title={i18nT('quests:components.quests.QuestRequestDialog.title')}
      messageLabel={i18nT('quests:components.quests.QuestRequestDialog.messageLabel')}
      initialMessage={search || filters}
      fieldLabels
      anonymousName={i18nT('quests:components.quests.QuestRequestDialog.guestName')}
      // Сервер берёт из адреса страницы только путь, поэтому поиск и условия — в тексте.
      buildMessage={(message) =>
        `${i18nT('quests:components.quests.QuestRequestDialog.context', { value1: search || '—', value2: filters || '—' })}\n\n${message}`}
      pageUrl={pathname}
      testIdPrefix="quest-request"
    />
  )
}
