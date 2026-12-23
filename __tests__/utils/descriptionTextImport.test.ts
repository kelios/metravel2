import {normalizeImportedDescriptionText,validateDescriptionTextMetadata,validateDescriptionTextSize,MAX_IMPORTED_DESCRIPTION_BYTES} from '@/utils/descriptionTextImport';
it('accepts UTF-8 multilingual/BOM plain content and supported generic-picker metadata',()=>{
  expect(normalizeImportedDescriptionText('\ufeffŁódź\nПривет 🌄\tтекст')).toBe('Łódź\nПривет 🌄\tтекст');
  expect(()=>validateDescriptionTextMetadata({uri:'file:///x',name:'story.txt',mimeType:'application/octet-stream'})).not.toThrow();
  expect(()=>validateDescriptionTextMetadata({uri:'file:///x',mimeType:'text/plain;charset=utf-8'})).not.toThrow();
});
it('rejects binary format even with misleading filename, PDF magic, corrupted decoding and oversized UTF-8 text',()=>{
  for(const [name,mimeType] of [['photo.png','image/png'],['text.txt','application/pdf'],['x.zip','application/octet-stream']])expect(()=>validateDescriptionTextMetadata({uri:'file:///x',name,mimeType})).toThrow('type');
  for(const raw of ['\u0000PNG','%PDF-1.6','PK\u0003\u0004foo','text\ufffd'])expect(()=>normalizeImportedDescriptionText(raw)).toThrow('type');
  expect(()=>normalizeImportedDescriptionText('🌄'.repeat(MAX_IMPORTED_DESCRIPTION_BYTES/4+1))).toThrow('size');
  expect(()=>validateDescriptionTextSize(undefined)).toThrow('size');
});
