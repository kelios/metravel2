import type { InertHtml } from '@/utils/inertHtml';

export interface TravelDescriptionHtmlProps {
  html: InertHtml;
  /** #4418: ключ тела статьи — по нему клиент находит отрисованный сервером остров. */
  sourceKey?: string;
  fullWidth: boolean;
  lang?: string;
}
