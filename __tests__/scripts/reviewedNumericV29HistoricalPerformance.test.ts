// Exact historical tracked receipt bytes; the remaining scope shape is an
// isolated synthetic unit fixture, never stored as release evidence.
const { select } = require('../../scripts/lib/reviewedNumericV29HistoricalPerformance')
const C = '/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/canonical'
const W = '/Users/juliasavran/PhpstormProjects/.s49-fe-v29-prior-proof-20261231/release-owner'
const OLD = '/Users/juliasavran/PhpstormProjects/.s49-fe-c68-ua-frozen.hVOqGg5P/worktree'
const P = '/Users/juliasavran/PhpstormProjects/metravel2'
const bytes = ["{\n  \"schema\": \"reviewed-performance-budget-standing-v3\",\n  \"task\": 5381,\n  \"base_sha\": \"4cbe7c1191e2df8f98c76ea65887ea36803acd1c\",\n  \"reference_sha256\": \"fbc3d42b2d47f7a1fa1e21541d1c523c0902e0cf0d1bbb2671efc5c692d482e8\",\n  \"probe_sha\": \"6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202\",\n  \"old_budget_sha256\": \"3ee4d058e449d3b542f78feff9f9c25e6e137edea41ea7e5a50281c1c464fe81\",\n  \"new_budget_sha256\": \"9dab0ba5e247d8bad816000ce64c7d4ba1ba877155d1ce9668865da743e2c027\",\n  \"growth_policy_sha256\": \"4d4efa3eaf6fda9947a8e289d3a569fb0a345197ff0d5450257b92ad51ca00e5\",\n  \"variants\": {\n    \"assistant-off\": {\n      \"archive\": \"6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T215922679Z-53768\",\n      \"manifest_sha256\": \"d6a34c08f09e69c539acfe7408497c41908186c9a35f6a4ac500f477ec1f9416\",\n      \"report_sha256\": \"5e98af3b42c0e3d5dd396d464cf20b2c07cb8e5fb2bfc6ce20af231cdc59be2b\",\n      \"log_name\": \"prod-6d665d4e3-20261224T215805Z.log\",\n      \"report_name\": \"bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T215914874Z-74d279bd5a52787f.json\"\n    },\n    \"assistant-on\": {\n      \"archive\": \"6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T220036024Z-66665\",\n      \"manifest_sha256\": \"f5f2d97f9e7dedfe3c24333020c276cef0b06c87a81ccb96477560b13f368bc6\",\n      \"report_sha256\": \"4e0ca55134812935530cce20e2fc68d9cb42f5b69760a1b550e46bc672895067\",\n      \"log_name\": \"prod-6d665d4e3-20261224T215924Z.log\",\n      \"report_name\": \"bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T220028186Z-5aa136f694e34516.json\"\n    }\n  },\n  \"growth_delta\": {\n    \"assistant-off\": {\n      \"total.raw\": 171295,\n      \"total.gzip\": 46595,\n      \"all.raw\": 180524,\n      \"all.gzip\": 49737,\n      \"all.files\": 0\n    },\n    \"assistant-on\": {\n      \"total.raw\": 170591,\n      \"total.gzip\": 45447,\n      \"all.raw\": 179820,\n      \"all.gzip\": 48590,\n      \"all.files\": 1\n    }\n  }\n}\n", "{\n  \"schema\": \"reviewed-performance-budget-migration-v1\",\n  \"task\": 5381,\n  \"base_sha\": \"de594105095e47247ff6a0e6dc5c622204f9b979\",\n  \"reference_sha256\": \"3c1924175f996abd8559d5e07a770d225f87bafeb283490a50676eafd16e73cd\",\n  \"probe_sha\": \"23ec61d75bb0786ac5310b9da145547f516ed795\",\n  \"old_budget_sha256\": \"8af0f3d7d62149e6df88f5a9c2f177ae26f800e4a4265f0856500f9a6da69ec3\",\n  \"new_budget_sha256\": \"3ee4d058e449d3b542f78feff9f9c25e6e137edea41ea7e5a50281c1c464fe81\",\n  \"growth_policy_sha256\": \"b6030043bf2a70c353da2d996c93796dbdd95878d876a1dde46f73245951395b\",\n  \"variants\": {\n    \"assistant-off\": {\n      \"archive\": \"23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195510073Z-92801\",\n      \"manifest_sha256\": \"ba349e35a2cebc9948916a10d4000d707e21a2ee08e32cb21f03826ae3ba7abb\",\n      \"report_sha256\": \"bf0e0da1765247f08f4e66bfe4ff7db2500c80e747018e1530598ff1a554615f\",\n      \"log_name\": \"prod-23ec61d75-20261223T195420Z.log\",\n      \"report_name\": \"bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195500228Z-dcfe284599446e8a.json\"\n    },\n    \"assistant-on\": {\n      \"archive\": \"23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195558953Z-1871\",\n      \"manifest_sha256\": \"fcd00f930de874c03edd23c7f5954aa95453a31ba7bb546d5f6ba98a24f2d63d\",\n      \"report_sha256\": \"fc7f13b630d2b0a47e51e307cc0f8f1222055ce527cb620422c1c0d3fc2cc8ba\",\n      \"log_name\": \"prod-23ec61d75-20261223T195511Z.log\",\n      \"report_name\": \"bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195548946Z-ea9290b65329412e.json\"\n    }\n  },\n  \"growth_delta\": {\n    \"assistant-off\": {\n      \"total.raw\": 514963,\n      \"total.gzip\": 207083,\n      \"all.raw\": 388743,\n      \"all.gzip\": 156360,\n      \"all.files\": 17\n    },\n    \"assistant-on\": {\n      \"total.raw\": 454919,\n      \"total.gzip\": 187386,\n      \"all.raw\": 328699,\n      \"all.gzip\": 136661,\n      \"all.files\": 15\n    }\n  }\n}\n"]
const probes = [
  {
    "source_sha": "82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5",
    "probe_sha": "23ec61d75bb0786ac5310b9da145547f516ed795",
    "base_sha": "de594105095e47247ff6a0e6dc5c622204f9b979",
    "receipt_sha256": "a696163b2bfc27937e38077210a85eaa27e566ed5ccc4ae943e60cf510de47c1",
    "variant": "assistant-off",
    "archive": "23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195510073Z-92801",
    "manifest_sha256": "ba349e35a2cebc9948916a10d4000d707e21a2ee08e32cb21f03826ae3ba7abb",
    "report_sha256": "bf0e0da1765247f08f4e66bfe4ff7db2500c80e747018e1530598ff1a554615f",
    "log_name": "prod-23ec61d75-20261223T195420Z.log",
    "report_name": "bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195500228Z-dcfe284599446e8a.json",
    "client_files": 477,
    "client_bytes": 33286831
  },
  {
    "source_sha": "82e9a2f0dc9b0a23ae5fc86391d3903467ce0bd5",
    "probe_sha": "23ec61d75bb0786ac5310b9da145547f516ed795",
    "base_sha": "de594105095e47247ff6a0e6dc5c622204f9b979",
    "receipt_sha256": "a696163b2bfc27937e38077210a85eaa27e566ed5ccc4ae943e60cf510de47c1",
    "variant": "assistant-on",
    "archive": "23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195558953Z-1871",
    "manifest_sha256": "fcd00f930de874c03edd23c7f5954aa95453a31ba7bb546d5f6ba98a24f2d63d",
    "report_sha256": "fc7f13b630d2b0a47e51e307cc0f8f1222055ce527cb620422c1c0d3fc2cc8ba",
    "log_name": "prod-23ec61d75-20261223T195511Z.log",
    "report_name": "bundle-budget-v1-23ec61d75bb0786ac5310b9da145547f516ed795-20261223T195548946Z-ea9290b65329412e.json",
    "client_files": 483,
    "client_bytes": 33478517
  },
  {
    "source_sha": "19ce0cb9e7075f89c1313bb70cec3856d89fbccf",
    "probe_sha": "6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202",
    "base_sha": "4cbe7c1191e2df8f98c76ea65887ea36803acd1c",
    "receipt_sha256": "52b08a57ab764c177b81976a0af3ad07c7ef5cb5b964697add7b95040023baf2",
    "variant": "assistant-off",
    "archive": "6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T215922679Z-53768",
    "manifest_sha256": "d6a34c08f09e69c539acfe7408497c41908186c9a35f6a4ac500f477ec1f9416",
    "report_sha256": "5e98af3b42c0e3d5dd396d464cf20b2c07cb8e5fb2bfc6ce20af231cdc59be2b",
    "log_name": "prod-6d665d4e3-20261224T215805Z.log",
    "report_name": "bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T215914874Z-74d279bd5a52787f.json",
    "client_files": 473,
    "client_bytes": 33750466
  },
  {
    "source_sha": "19ce0cb9e7075f89c1313bb70cec3856d89fbccf",
    "probe_sha": "6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202",
    "base_sha": "4cbe7c1191e2df8f98c76ea65887ea36803acd1c",
    "receipt_sha256": "52b08a57ab764c177b81976a0af3ad07c7ef5cb5b964697add7b95040023baf2",
    "variant": "assistant-on",
    "archive": "6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T220036024Z-66665",
    "manifest_sha256": "f5f2d97f9e7dedfe3c24333020c276cef0b06c87a81ccb96477560b13f368bc6",
    "report_sha256": "4e0ca55134812935530cce20e2fc68d9cb42f5b69760a1b550e46bc672895067",
    "log_name": "prod-6d665d4e3-20261224T215924Z.log",
    "report_name": "bundle-budget-v1-6d665d4e3f52a8d2d71c1a1ba6167da59ff1e202-20261224T220028186Z-5aa136f694e34516.json",
    "client_files": 480,
    "client_bytes": 33932058
  }
]
const scope = () => ({ schema: 'reviewed-c67-active-performance-archive-transfer-scope-v1', task: 5539, source_root: P, destination_root: OLD, source_untouched: true, files: Array.from({ length: 1929 }, (_, i) => ({ size: i === 0 ? 136261817 : 0 })), objects: Array(8).fill(null), probe_sets: probes })
const input = (index = 2) => { const p = probes[index]; return { root: W, canonicalRoot: C, rev: p.source_sha, receiptBytes: Buffer.from(bytes[index < 2 ? 1 : 0]), variant: p.variant, row: Object.fromEntries(['archive', 'manifest_sha256', 'report_sha256', 'log_name', 'report_name'].map((k) => [k, p[k as keyof typeof p]])), scope: scope() } }
// The only admitted layout is the two reviewed historical receipt identities,
// exact original source/continuation, four variants and three protected roots.
test.each([0,1,2,3])('selects exact historical probe %i', index => expect(select(input(index))).toEqual(probes[index]))
test('admits only named current protected roots, not arbitrary archive roots', () => {
 expect(select({ ...input(), root: C })).toEqual(probes[2]);
 expect(select({ ...input(), root: C.replace('/canonical','/worktrees/deploy-prod') })).toEqual(probes[2]);
 expect(() => select({ ...input(), root: P })).toThrow();
 expect(select({ ...input(), canonicalRoot: OLD })).toBeNull();
 expect(select({ ...input(), canonicalRoot: '/private/tmp/fake' })).toBeNull();
})
test('never maps tampered or wrong independently approved receipt/source/variant/path to P', () => {
 const x = input(); const tampered = Buffer.concat([x.receiptBytes, Buffer.from(' ')]);
 expect(select({ ...x, receiptBytes: tampered })).toBeNull();
 expect(() => select({ ...x, rev: probes[0].source_sha })).toThrow();
 expect(() => select({ ...x, variant: 'assistant-other' })).toThrow();
 expect(() => select({ ...x, row: { ...x.row, archive: '../other' } })).toThrow();
 expect(() => select({ ...x, scope: { ...x.scope, source_root: OLD } })).toThrow();
 expect(() => select({ ...x, scope: { ...x.scope, files: [] } })).toThrow();
 expect(select({ ...x, rev: 'b65ae846c982b3138c9616951dbb6a8d8c7e1ddc' })).toEqual(probes[2]);
})
