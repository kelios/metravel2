import { translate as i18nT } from '@/i18n';

export class HeicConversionError extends Error {
  constructor(cause?: unknown) {
    super(i18nT('shared:utils.webImageUpload.ne_udalos_preobrazovat_heic_v_brauzere_4286f759'));
    this.name = 'HeicConversionError';
    Object.defineProperty(this, 'cause', {
      configurable: true,
      value: cause,
      writable: true,
    });
  }
}

export type WebImageUploadOptions = { maxSide?: number };

/** Keep shared callers safe without bundling the LGPL browser HEIC decoder on native. */
export async function prepareWebImageFileForUpload(file: File, _options?: WebImageUploadOptions): Promise<File> {
  return file;
}
