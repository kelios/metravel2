import { useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/context/AuthContext';
import { isAuthTransitionBlocked, subscribeAuthTransition } from '@/utils/authTransition';
import { usePathname } from 'expo-router';

import {
  initFilters,
  normalizeCategoryTravelAddress,
  normalizeTravelCategories,
} from '@/hooks/useTravelFilters';

import InstantSEO from '@/components/seo/LazyInstantSEO';
import UpsertTravelView from '@/components/travel/upsert/UpsertTravelView';
import { PendingPointPhotoSession } from '@/components/travel/upsert/PendingPointPhotoSession';
import { useUpsertTravelController, type PlaceRequestEditorContext } from '@/components/travel/upsert/useUpsertTravelController';
import { buildCanonicalUrl } from '@/utils/seo';
import { UPSERT_TRAVEL_NEW_PATH, buildUpsertTravelSeoText } from '@/components/travel/upsert/upsertTravelSeo';


export { initFilters, normalizeCategoryTravelAddress, normalizeTravelCategories };

type EditorProps = { placeRequestContext?: PlaceRequestEditorContext };

export default function UpsertTravel({ placeRequestContext }: EditorProps) {
  const { userId, authReady } = useAuth();
  // Session publication can release its barrier after the new owner has already
  // been written to the auth store. Observe the barrier itself so the final
  // release triggers a remount even without another Zustand update.
  const blocked = useSyncExternalStore(subscribeAuthTransition, isAuthTransitionBlocked, () => true);
  const verified = authReady && !blocked;
  const [ownerId, setOwnerId] = useState(userId);
  // A verified account change must reload the entire author-owned form. A
  // temporary masked/unknown session is not an authoritative new owner.
  if (verified && ownerId !== userId) setOwnerId(userId);
  // Keep the owner controller mounted during a temporary barrier, but never
  // render its private form (or native/modal previews) before this owner is verified.
  const privateViewPending = !verified || ownerId !== userId;
  return <PendingPointPhotoSession key={JSON.stringify(ownerId)}><TravelEditor placeRequestContext={placeRequestContext} privateViewPending={privateViewPending} /></PendingPointPhotoSession>;
}

function TravelEditor({ placeRequestContext, privateViewPending }: EditorProps & { privateViewPending: boolean }) {
  const controller = useUpsertTravelController(placeRequestContext, privateViewPending);
  const pathname = usePathname();

  const canExposeDraft = !privateViewPending && controller.isAuthenticated && controller.hasAccess && !controller.isInitialLoading;
  const seo = useMemo(() => {
    const normalizedPath = pathname || (controller.isNew ? UPSERT_TRAVEL_NEW_PATH : `/travel/${canExposeDraft ? controller.formData?.id ?? '' : ''}`);

    return {
      ...buildUpsertTravelSeoText(controller.isNew, canExposeDraft ? controller.formData?.name : undefined),
      canonical: buildCanonicalUrl(normalizedPath),
      headKey: controller.isNew ? 'travel-upsert-new' : `travel-upsert-${canExposeDraft ? controller.formData?.id ?? 'edit' : 'unverified'}`,
    };
  }, [canExposeDraft, controller.formData?.id, controller.formData?.name, controller.isNew, pathname]);

  return (
    <>
      <InstantSEO
        headKey={seo.headKey}
        title={seo.title}
        description={seo.description}
        canonical={seo.canonical}
        robots="noindex, nofollow"
      />
      <UpsertTravelView controller={controller} privateViewPending={privateViewPending} />
    </>
  );
}
