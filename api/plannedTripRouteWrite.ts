import type { PlannedTrip, UpdateRouteInput } from './plannedTripsTypes';
import type { PlannedTripDto } from './plannedTripsNormalizers';
import { incompatibleOvernightCurrency, overnightCurrencyCodes, parseOvernightPrice } from '@/utils/overnightBooking';
import type { SettingsOwnerScope } from '@/utils/settingsOwnerScope';

export type RouteWriteSource = Pick<PlannedTrip, 'id' | 'organizer' | 'route' | 'overnightCurrencyCodes'>;
export type RouteWrite = UpdateRouteInput & { source: RouteWriteSource; scope: SettingsOwnerScope; session: SettingsOwnerScope };

export function currencyBaseline(trip: RouteWriteSource) {
  return JSON.stringify([trip.id, trip.organizer.id, trip.overnightCurrencyCodes,
    trip.route.flatMap((p, index) => p.type === 'overnight'
      ? [[index, p.id, p.booking?.price, p.booking?.currency]] : [])]);
}

export function versionedRouteWrite({ tripId, source, scope, session, route }: RouteWrite): boolean {
  scope.beforeFetch();
  if (scope.owner !== session.owner || source.id !== tripId || String(source.organizer.id) !== scope.owner) throw new Error('Trip owner mismatch');
  const codes = overnightCurrencyCodes(source.overnightCurrencyCodes);
  // A full replacement also deletes points missing from the outgoing draft.
  if (incompatibleOvernightCurrency(source.route, codes) || incompatibleOvernightCurrency(route, codes)) {
    throw new Error('Incompatible overnight currency');
  }
  for (const point of [...source.route, ...route]) {
    const price = point.booking?.price;
    if (point.type === 'overnight' && price != null && parseOvernightPrice(price) == null) {
      throw new Error('Invalid overnight price');
    }
  }
  return Boolean(codes);
}

type SentPoint = { order: number; point_type: string; price?: number | null; currency?: string | null };

export function assertRouteReceipt(dto: PlannedTripDto, write: RouteWrite, sent: SentPoint[], versioned: boolean, method: 'GET' | 'PUT' = 'PUT') {
  write.session.beforeFetch();
  const points = dto?.route?.points;
  if (dto?.id !== write.tripId || !dto.owner || typeof dto.owner !== 'object'
    || String(dto.owner.id) !== write.session.owner || !Array.isArray(points) || points.length !== sent.length
    || (versioned && !overnightCurrencyCodes(dto.overnight_currency_codes))) {
    throw new Error('Invalid route acknowledgement');
  }
  sent.forEach((point, index) => {
    const echo = points[index];
    // Existing order can have gaps. Only the replacement assigns contiguous numbers.
    const order = echo?.order;
    const validPosition = method === 'GET'
      ? typeof order === 'number' && Number.isSafeInteger(order) && order >= 0
        && (index === 0 || order > Number(points[index - 1].order))
        && echo.id != null && String(echo.id) === write.source.route[index].id
      : order === point.order;
    if (!validPosition || echo.point_type !== point.point_type) {
      throw new Error('Invalid route order or type');
    }
    if (point.point_type !== 'overnight') return;
    if ((versioned ? echo.currency !== point.currency : echo.currency != null)
      || (point.price == null ? echo.price !== null : parseOvernightPrice(echo.price) !== point.price)) {
      throw new Error('Invalid overnight acknowledgement');
    }
  });
}
