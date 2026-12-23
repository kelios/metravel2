import {readUriAsText} from './fileTransfer';
import {validateDescriptionTextMetadata,validateDescriptionTextSize,normalizeImportedDescriptionText,type DescriptionTextAsset,DescriptionImportError} from './descriptionTextImport';
export async function readDescriptionText(asset:DescriptionTextAsset):Promise<string>{
  validateDescriptionTextMetadata(asset);
  // The picker copies to our cache. Its metadata is not the bound for reading
  // that file; verify actual size even if the provider supplied a small size.
  if(asset.size!==undefined)validateDescriptionTextSize(asset.size);
  const {getInfoAsync}=await import('expo-file-system/legacy');
  const info=await getInfoAsync(asset.uri);
  if(!info.exists||info.isDirectory||!('size' in info))throw new DescriptionImportError('size');
  validateDescriptionTextSize(info.size);
  return normalizeImportedDescriptionText(await readUriAsText(asset.uri));
}
