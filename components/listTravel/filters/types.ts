export interface FilterOption {
  id: string;
  name: string;
  count?: number;
  countIsCurrent?: boolean;
}

export interface FilterGroup {
  key: string;
  title: string;
  options: FilterOption[];
  multiSelect?: boolean;
  icon?: string;
  searchable?: boolean;
  /** Не участвует в раскрытии первых двух групп на desktop. */
  startsCollapsed?: boolean;
}

export type FilterState = Record<string, string[]> & {
  year?: string | number;
  moderation?: number;
  draftsOnly?: boolean;
  publishedOnly?: boolean;
  allAuthorsUnpublishedOnly?: boolean;
  /** #3576: флаг быстрого чипа «Без машины». */
  without_car?: boolean;
};
