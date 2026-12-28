import { useDropzone as vendorHook } from 'react-dropzone'
import { createWebDropzoneView } from '@/components/travel/WebDropzoneView'
import { createWebGalleryDropzoneControls } from '@/components/travel/gallery/WebGalleryDropzoneControls'

jest.mock('react-dropzone', () => ({ useDropzone: jest.fn() }))
jest.mock('@/components/travel/WebDropzoneView', () => ({
  createWebDropzoneView: jest.fn(() => function PhotoControl() { return null }),
}))
jest.mock('@/components/travel/gallery/WebGalleryDropzoneControls', () => ({
  createWebGalleryDropzoneControls: jest.fn(() => function GalleryControl() { return null }),
}))

it('binds distinct stable controls to the same hook without executing it at module load', async () => {
  // Global beforeEach clears mock calls. Evaluate the deferred entry after it,
  // just as a real upload control loads it on demand.
  const { useDropzone, WebDropzoneView, WebGalleryDropzoneControls } = await import('@/components/travel/dropzoneVendor')
  expect(useDropzone).toBe(vendorHook)
  expect(createWebDropzoneView).toHaveBeenCalledWith(vendorHook)
  expect(createWebGalleryDropzoneControls).toHaveBeenCalledWith(vendorHook)
  expect(WebDropzoneView).not.toBe(WebGalleryDropzoneControls)
  expect(vendorHook).not.toHaveBeenCalled()
  const again = await import('@/components/travel/dropzoneVendor')
  expect(again.WebDropzoneView).toBe(WebDropzoneView)
  expect(again.WebGalleryDropzoneControls).toBe(WebGalleryDropzoneControls)
  expect(createWebDropzoneView).toHaveBeenCalledTimes(1)
  expect(createWebGalleryDropzoneControls).toHaveBeenCalledTimes(1)
})
