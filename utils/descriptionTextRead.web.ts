import {validateDescriptionTextMetadata,validateDescriptionTextSize,normalizeImportedDescriptionText,type DescriptionTextAsset,DescriptionImportError} from './descriptionTextImport';
export async function readDescriptionText(asset:DescriptionTextAsset):Promise<string>{
  validateDescriptionTextMetadata(asset);
  if(!asset.file)throw new DescriptionImportError('type');
  validateDescriptionTextSize(asset.file.size);
  let text:string;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(await asset.file.arrayBuffer());}catch{throw new DescriptionImportError('type');}
  return normalizeImportedDescriptionText(text);
}
