/* global require, module */
const {z} = require('zod');

const MAX_TEXT_BYTES = 2 * 1024 * 1024;
const MAX_PLAN_BYTES = 16 * 1024 * 1024;
const BASE = 'https://metravel.by/travel-books/';
const id = z.string().max(160).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*$/);
const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const profileId = z.enum(['pocket-150x100','album-a5']);
const component = z.enum(['body','cover']);
const pageCount = z.number().int().min(1).max(1000);
const identityFields = {bookId:id,profileId,component,sourceSha256:sha256,pageCount};
const hasControl=(value,allowLineFeed=false)=>Array.from(value).some(ch=>{const code=ch.codePointAt(0);return (code<32&&!(allowLineFeed&&code===10))||code===127;});
const text = z.string().min(1).max(16000).refine(s=>s===s.normalize('NFC').trim()&&!hasControl(s,true)&&!s.includes('\ufffd'));
function safeHref(value) {
  try {
    if (/[\s\\]/.test(value)||hasControl(value)||/%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)) return false;
    const url = new URL(value);
    // Only application-owned HTTPS destinations. Never turn arbitrary PDF URLs into active links.
    return url.origin==='https://metravel.by' && !url.username && !url.password && url.href===value;
  } catch { return false; }
}
const block = z.discriminatedUnion('kind',[
  z.strictObject({kind:z.literal('heading'),level:z.number().int().min(1).max(6),text}),
  z.strictObject({kind:z.literal('paragraph'),text}),
  z.strictObject({kind:z.literal('link'),text,href:z.string().max(2048).refine(safeHref)}),
]);
const page = z.discriminatedUnion('status',[
  z.strictObject({number:pageCount,status:z.literal('verified'),blocks:z.array(block).min(1).max(128)}),
  // Blank is an explicit human visual review, never inferred from extraction.
  z.strictObject({number:pageCount,status:z.literal('blank'),visualBlank:z.literal(true)}),
  z.strictObject({number:pageCount,status:z.literal('unavailable')}),
]);
function ordered(value,ctx) {
  if(value.pages.length!==value.pageCount||value.pages.some((p,i)=>p.number!==i+1))ctx.addIssue({code:'custom',message:'Text layer must identify every exact ordered PDF page'});
}
const textLayerDocumentSchema = z.strictObject({schemaVersion:z.literal(1),...identityFields,revision:id,contentLocale:z.literal('ru'),pages:z.array(page).min(1).max(1000)}).superRefine(ordered);
const reviewedGroupSchema = z.strictObject({...identityFields,sourceRevision:id,contentLocale:z.literal('ru'),pages:z.array(page).min(1).max(1000)}).superRefine(ordered);
const reviewedTextPlanSchema = z.strictObject({schemaVersion:z.literal(1),groups:z.array(reviewedGroupSchema).min(1).max(48)}).superRefine((value,ctx)=>{
  const keys=value.groups.map(g=>g.bookId+':'+g.profileId+':'+g.component);
  if(new Set(keys).size!==keys.length)ctx.addIssue({code:'custom',message:'Duplicate reviewed text group'});
});
function textLayerUri(d) {
  return `${BASE}${d.bookId}/${d.revision}/${d.profileId}/read-${d.component}-text-v1.${d.sha256}.json`;
}
const textLayerDescriptorSchema = z.strictObject({schemaVersion:z.literal(1),kind:z.literal('page-text-layer'),...identityFields,revision:id,mime:z.literal('application/json'),bytes:z.number().int().min(1).max(MAX_TEXT_BYTES),sha256,uri:z.string().max(500)}).refine(d=>d.uri===textLayerUri(d),'Exact same-origin immutable text layer URI required');
const matchesIdentity=(actual,expected)=>['bookId','revision','profileId','component','sourceSha256','pageCount'].every(k=>actual[k]===expected[k]);
function validateTextLayerDocument(descriptor, document) {
  const d=textLayerDescriptorSchema.parse(descriptor);
  const parsed=textLayerDocumentSchema.parse(document);
  if(!matchesIdentity(parsed,d))throw new Error('Text layer JSON differs from exact reading PDF identity');
  return parsed;
}
module.exports={MAX_TEXT_BYTES,MAX_PLAN_BYTES,textLayerDescriptorSchema,textLayerDocumentSchema,reviewedTextPlanSchema,textLayerUri,matchesIdentity,validateTextLayerDocument};
