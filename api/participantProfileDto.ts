import { translate as i18nT } from '@/i18n';

/** Nested *_profile fields can still be legacy strings. Transport only; no contact data. */
export interface ProfileObject {
  id?: number;
  name?: string | null;
  avatar?: string | null;
}
export type ProfileField = ProfileObject | string | null;

type ProfileParty = { id: number; name: string; avatarUrl: string | null };

const isProfileObject = (value: ProfileField | undefined): value is ProfileObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const readProfile = (profile: ProfileField | undefined, id: number, fallbackName: () => string): ProfileParty => {
  const object = isProfileObject(profile) ? profile : undefined;
  const name = object?.name?.trim() || (typeof profile === 'string' ? profile.trim() : '');
  return {
    id: typeof object?.id === 'number' ? object.id : id,
    name: name || fallbackName(),
    avatarUrl: object?.avatar ?? null,
  };
};

/** Missing trip participant ID is represented by 0, with translated anonymous name. */
export const mapParticipantProfile = (profile: ProfileField | undefined, fallbackId: number | null): ProfileParty =>
  readProfile(profile, fallbackId ?? 0, () => fallbackId != null
    ? `#${fallbackId}` : i18nT('errorsStatic:api.plannedTrips.participantFallback'));

/** Contact requests always have an explicit requester/target ID in the transport. */
export const mapContactProfile = (profile: ProfileField | undefined, fallbackId: number): ProfileParty =>
  readProfile(profile, fallbackId, () => `#${fallbackId}`);
