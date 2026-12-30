// Shared pure policy is also consumed by the Node static HTML generator.
export {
  classifyIncomingAppLink,
  mapIncomingAppLinkToHref,
  mapNotificationPayloadToHref,
} from './incomingAppLinkPolicy';
export type { AndroidAppLinkPath, IncomingAppLinkDecision } from './incomingAppLinkPolicy';
