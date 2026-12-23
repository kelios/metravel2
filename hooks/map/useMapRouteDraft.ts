import type { MapRouteDraftControls } from './useMapRouteDraft.types';
export type { MapRouteDraftControls } from './useMapRouteDraft.types';

/** Native keeps existing route-store persistence; tab-draft controls are web-only. */
export const useMapRouteDraft = (_isFocused: boolean, _onResume: () => void): MapRouteDraftControls | null => null;
