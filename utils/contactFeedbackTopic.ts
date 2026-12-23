import { translate as i18nT } from '@/i18n'

export const CONTACT_TOPICS = ['none', 'quest', 'app', 'route', 'other'] as const
export type ContactTopic = typeof CONTACT_TOPICS[number]

export const contactTopicLabel = (topic: ContactTopic): string => {
  switch (topic) {
    case 'quest': return i18nT('homeStatic:contactTopic.quest')
    case 'app': return i18nT('homeStatic:contactTopic.app')
    case 'route': return i18nT('homeStatic:contactTopic.route')
    case 'other': return i18nT('homeStatic:contactTopic.other')
    default: return i18nT('homeStatic:contactTopic.none')
  }
}

// The current feedback endpoint accepts message text, not a subject field.
// Only a selected topic is added to the explicit submission, never analytics.
export const formatContactFeedbackMessage = (message: string, topic: ContactTopic): string =>
  topic === 'none' || !message.trim() ? message.trim()
    : `${i18nT('homeStatic:contactTopic.prefix', { topic: contactTopicLabel(topic) })}\n\n${message.trim()}`
