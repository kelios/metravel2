import { useCallback } from 'react';
import { useRouter, type Href } from 'expo-router';
import { profileMessageHref, subscribedProfileHref, subscribedTravelHref } from '@/utils/profileNavigationActions';

export const useProfileNavigationActions = () => {
  const router = useRouter();
  const handleMessageUser = useCallback((id: number) => {
    const href = profileMessageHref(id);
    if (href) router.push(href);
  }, [router]);
  const handleOpenSubscribedTravel = useCallback((url: string) => {
    const href = subscribedTravelHref(url);
    if (href) router.push(href as Href);
  }, [router]);
  const handleOpenSubscribedProfile = useCallback((id: number) => {
    const href = subscribedProfileHref(id);
    if (href) router.push(href);
  }, [router]);
  const handleFindTravels = useCallback(() => router.push('/search'), [router]);
  return { handleMessageUser, handleOpenSubscribedTravel, handleOpenSubscribedProfile, handleFindTravels };
};
