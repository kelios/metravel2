import { mapContactProfile, mapParticipantProfile, type ProfileField } from '@/api/participantProfileDto';
import { translate as i18nT } from '@/i18n';

describe('participant/contact DTO parity', () => {
  const fixtures: [ProfileField | undefined, number, { id: number; name: string; avatarUrl: string | null }][] = [
    [{ id: 8, name: '  Anna  ', avatar: 'https://example.test/a.jpg' }, 5, { id: 8, name: 'Anna', avatarUrl: 'https://example.test/a.jpg' }],
    [' Legacy name ', 5, { id: 5, name: 'Legacy name', avatarUrl: null }],
    [{ name: ' ', avatar: '' }, 5, { id: 5, name: '#5', avatarUrl: '' }],
    [null, 5, { id: 5, name: '#5', avatarUrl: null }],
    [undefined, 0, { id: 0, name: '#0', avatarUrl: null }],
    [[] as unknown as ProfileField, 5, { id: 5, name: '#5', avatarUrl: null }],
  ];
  it.each(fixtures)('preserves profile shape for %p', (profile, fallback, expected) => {
    expect(mapParticipantProfile(profile, fallback)).toEqual(expected);
    expect(mapContactProfile(profile, fallback)).toEqual(expected);
  });

  it('uses the localized unknown applicant fallback only when the trip ID is missing', () => {
    expect(mapParticipantProfile(null, null)).toEqual({
      id: 0, name: i18nT('errorsStatic:api.plannedTrips.participantFallback'), avatarUrl: null,
    });
    expect(mapParticipantProfile({ id: 8 }, null)).toEqual({
      id: 8, name: i18nT('errorsStatic:api.plannedTrips.participantFallback'), avatarUrl: null,
    });
    expect(mapContactProfile(null, 8)).toEqual({ id: 8, name: '#8', avatarUrl: null });
  });
});
