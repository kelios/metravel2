export interface MapRouteDraftControls {
  mode: 'hidden' | 'save' | 'saved' | 'restore';
  failed: boolean;
  save: () => void;
  discard: () => void;
  resume: () => void;
}
