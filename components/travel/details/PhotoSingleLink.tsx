import type { PhotoSingleLinkProps } from './PhotoSingleLink.web'

// Native has no browser copy action. Keep the shared lazy extras module
// platform-resolved without importing DOM or clipboard runtime on native.
export default function PhotoSingleLink(_props: PhotoSingleLinkProps) {
  return null
}
