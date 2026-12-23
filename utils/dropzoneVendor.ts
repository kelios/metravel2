// #1148: sole sync owner of react-dropzone, reached only by the two web photo
// upload lazy factories. The vendor and both small controls share one async entry:
// each upload control always needs the hook, while keeping it off the eager graph.
import { useDropzone } from 'react-dropzone'
import { createWebDropzoneView } from '@/components/travel/WebDropzoneView'
import { createWebGalleryDropzoneControls } from '@/components/travel/gallery/WebGalleryDropzoneControls'

export { useDropzone }
export const WebDropzoneView = createWebDropzoneView(useDropzone)
export const WebGalleryDropzoneControls = createWebGalleryDropzoneControls(useDropzone)
