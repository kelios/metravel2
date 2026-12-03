export type TravelMapPointId = string | number

export type TravelMapPointSelectionProps = {
  /** One request from the article list to reveal a marker. */
  highlightedPoint?: { coord: string; key: string; pointId?: TravelMapPointId }
  /** The selection persists independently of the focus request and popup. */
  selectedPointId?: TravelMapPointId | null
  onPointSelect?: (pointId: TravelMapPointId) => void
}

export function isSelectedTravelMapPoint(
  pointId: TravelMapPointId | null | undefined,
  selectedPointId: TravelMapPointId | null | undefined,
): boolean {
  return pointId != null && selectedPointId != null && String(pointId) === String(selectedPointId)
}
