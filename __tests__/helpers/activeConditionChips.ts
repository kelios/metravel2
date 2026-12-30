import {
  attachActiveConditionActions,
  createActiveConditionSelector,
} from '@/components/listTravel/ListTravelBase.helpers'

type SelectorInput = Parameters<ReturnType<typeof createActiveConditionSelector>>[0]

/** Чипы условий так, как их собирает `ListTravelBase`: селектор описаний и действия поверх. */
export const buildActiveConditionChips = ({ onSelect, setSearch, ...input }: Omit<SelectorInput, 'locale'> & {
  onSelect: (key: string, value: unknown) => void
  setSearch: (value: string) => void
}) => attachActiveConditionActions(createActiveConditionSelector()({ ...input, locale: 'ru' }), onSelect, setSearch)
