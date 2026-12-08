import React from 'react';
import {useLocalSearchParams} from 'expo-router';
import {useHydrationReady} from '@/hooks/useHydrationReady';
import {useBookCopy} from '../bookCopy';
import {EditionIcon,useEditionLink} from '../edition/EditionParts.web';
import {catalogueReturnHref,type CatalogueRouteParams} from './catalogueLocation';

export default function CatalogueBackLink(){
  const t=useBookCopy();
  const link=useEditionLink();
  const params=useLocalSearchParams<CatalogueRouteParams>();
  const hydrated=useHydrationReady();
  const href=hydrated?catalogueReturnHref(params??{}):'/books';
  return <p className="rbe-foot"><a className="rbe-link" href={href} onClick={link(href)}><EditionIcon name="arrow-left" size={16}/>{t('back')}</a></p>;
}
