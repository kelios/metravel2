import React from 'react'
import type { useDropzone as UseDropzoneHook } from 'react-dropzone'

import { GalleryControls, GalleryFileTarget, DISABLED_DROPZONE_PROPS } from './GalleryControls'
import type { GalleryControlsStyles } from './GalleryControls'
import { WEB_SUPPORTED_UPLOAD_EXTENSIONS } from './utils'

// #1148: the factory receives the hook from the sole deferred dropzone entry.
// Keep react-dropzone a type-only dependency here. The hook remains unconditional
// inside the bound component.

// Hint the picker without splitting the ordered batch into two lists.
// ImageGallery validates every slot before uploading, including drag-and-drop.
const INPUT_ACCEPT = [
  'image/*', 'image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence',
  ...WEB_SUPPORTED_UPLOAD_EXTENSIONS,
].join(',')

export type WebGalleryDropzoneControlsProps = {
  styles: GalleryControlsStyles
  colors: any
  imagesCount: number
  confirmedCount?: number
  maxImages: number
  isMobileWeb: boolean
  isUploading: boolean
  batchUploadProgress: { current: number; total: number } | null
  hasErrors: boolean
  selectableCount: number
  selectedCount: number
  allSelected: boolean
  onFiles: (files: File[]) => void
  onTakePhoto: () => void
  onToggleSelectAll: () => void
  onDeleteSelected: () => void
}

export const createWebGalleryDropzoneControls = (
  useDropzone: typeof UseDropzoneHook,
): React.FC<WebGalleryDropzoneControlsProps> => {
  type TargetProps = Pick<WebGalleryDropzoneControlsProps, 'styles' | 'colors' | 'isMobileWeb' | 'isUploading' | 'onFiles'> & {
    openPicker: React.Ref<() => void>
    restoreFocus: React.RefObject<boolean>
  }
  const FileTarget = ({ styles, colors, isMobileWeb, isUploading, onFiles, openPicker, restoreFocus }: TargetProps) => {
    const active = React.useRef(false)
    const { getRootProps, getInputProps, rootRef, inputRef, isDragActive, open } = useDropzone({
      disabled: isUploading,
      multiple: true,
      noClick: isMobileWeb,
      noKeyboard: isMobileWeb,
      noDrag: isMobileWeb,
      onDrop: files => {
        // File extraction is asynchronous. Ignore a late result from an old picker.
        if (!active.current) return
        const root = rootRef.current
        const input = inputRef.current
        const focused = root?.ownerDocument?.activeElement
        restoreFocus.current = Boolean(focused && (focused === root || focused === input))
        if (input) input.value = ''
        onFiles(files)
      },
    })
    React.useImperativeHandle(openPicker, () => open, [open])
    React.useLayoutEffect(() => {
      active.current = true
      const root = rootRef.current
      const doc = root?.ownerDocument
      if (restoreFocus.current && doc && doc.activeElement === doc.body) root.focus({ preventScroll: true })
      restoreFocus.current = false
      return () => { active.current = false }
    }, [restoreFocus, rootRef])

    // tabIndex из getRootProps уходит отдельным полем: GalleryControls применяет
    // его к своему контейнеру, не смешивая с остальными DOM-пропсами зоны.
    const { tabIndex, ...rootProps } = getRootProps()
    const normalizedTabIndex: 0 | -1 | undefined = tabIndex === 0
      ? 0
      : tabIndex === -1
        ? -1
        : undefined
    const dropzone = {
      // A disabled react-dropzone removes its own handlers, including preventDefault.
      rootProps: isUploading ? { ...rootProps, ...DISABLED_DROPZONE_PROPS } : rootProps,
      tabIndex: isUploading ? -1 as const : normalizedTabIndex,
    }

    return (
      <GalleryFileTarget
        styles={styles}
        colors={colors}
        isMobileWeb={isMobileWeb}
        isDragActive={isDragActive}
        isUploading={isUploading}
        dropzone={dropzone}
        inputProps={getInputProps({ accept: INPUT_ACCEPT, disabled: isUploading })}
      />
    )
  }

  const WebGalleryDropzoneControls: React.FC<WebGalleryDropzoneControlsProps> = ({ onFiles, ...props }) => {
    const [selection, reset] = React.useReducer((value: number) => value + 1, 0)
    const openPicker = React.useRef<() => void>(null)
    const restoreFocus = React.useRef(false)
    return (
      <GalleryControls
        {...props}
        onSelectFromGallery={() => openPicker.current?.()}
        fileTarget={(
          <FileTarget
            key={selection}
            styles={props.styles}
            colors={props.colors}
            isMobileWeb={props.isMobileWeb}
            isUploading={props.isUploading}
            openPicker={openPicker}
            restoreFocus={restoreFocus}
            onFiles={files => {
              // react-dropzone retains acceptedFiles in its reducer. Release
              // the entire instance even if the gallery rejects this batch.
              try { if (!props.isUploading) onFiles(files) } finally { reset() }
            }}
          />
        )}
      />
    )
  }
  return WebGalleryDropzoneControls
}
