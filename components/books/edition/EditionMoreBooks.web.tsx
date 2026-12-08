import React,{useId} from 'react';
import {useLocalSearchParams} from 'expo-router';
import {useHydrationReady} from '@/hooks/useHydrationReady';
import type {ReadyBookSummary} from '@/services/book/readyBooks/bookMetadata';
import {useBookCopy} from '../bookCopy';
import {catalogCard} from '../catalog/ReadyBooksCatalogContent.web';
import {catalogueFilterFromParams,catalogueHref,type CatalogueRouteParams} from '../catalog/catalogueLocation';
import {useEditionLink} from './EditionParts.web';
import {stopCountPhrase} from './editionModel';

/**
 * «Ещё книги»: up to four other editions, named like the catalogue cards
 * («страна · стиль») so equal titles stay distinct (#2953). */
export default function EditionMoreBooks({books,otherStyles,selectedProfileId}:{
  books:readonly ReadyBookSummary[];otherStyles:readonly Pick<ReadyBookSummary,'id'>[];selectedProfileId?:string;
}){
  const t=useBookCopy();
  const id=useId();
  const link=useEditionLink();
  const params=useLocalSearchParams<CatalogueRouteParams>();
  const hydrated=useHydrationReady();
  const filter=catalogueFilterFromParams(hydrated?(params??{}):{});
  if(!books.length)return null;
  return <section className="rbe-block" aria-labelledby={id}>
    <h2 id={id}>{t('moreTitle')}</h2>
    <ul className="rbe-more">{books.map(book=>{
      const card=catalogCard(book,t);
      const path=`/books/${book.slug}` as const;
      const sameBookStyle=otherStyles.some(other=>other.id===book.id);
      const destination=sameBookStyle?catalogueHref(path,filter):path;
      const retainProfile=sameBookStyle&&selectedProfileId
        &&book.profiles[0]?.id!==selectedProfileId
        &&book.profiles.some(profile=>profile.id===selectedProfileId);
      const href=retainProfile
        ?`${destination}${destination.includes('?')?'&':'?'}profile=${encodeURIComponent(selectedProfileId)}`
        :destination;
      return <li key={book.id}><a href={href} onClick={link(href)}>
        <span className="rbe-more-thumb"><img src={book.coverUri} alt="" loading="lazy" decoding="async"/></span>
        <span className="rbe-more-body"><span className="rbe-h3" lang={card.titleLang}>{card.title}</span><span className="rbe-small">{stopCountPhrase(book,t)}</span></span>
      </a></li>;
    })}</ul>
  </section>;
}
