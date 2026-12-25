import { build } from 'esbuild';
import {test,expect} from '@playwright/test';
import type * as NativeHtmlModule from '../components/article/articleEditorNativeHtml';

/**
 * The product module reaches `react-native` and `expo-localization`, whose published
 * sources Node cannot parse. Bundle the real module and supply only those two runtimes.
 */
const RUNTIME_STUBS: Record<string, string> = {
  'react-native': 'export const Platform = { OS: "ios", select: (options) => options.ios ?? options.native ?? options.default }',
  'expo-localization': 'export const getLocales = () => [{ languageCode: "ru", languageTag: "ru-RU" }]',
};
let buildArticleEditorNativeHtml: typeof NativeHtmlModule.buildArticleEditorNativeHtml;
test.beforeAll(async()=>{
  const result=await build({
    absWorkingDir:process.cwd(),entryPoints:['components/article/articleEditorNativeHtml.ts'],
    bundle:true,write:false,format:'cjs',platform:'node',logLevel:'silent',
    plugins:[{name:'native-runtime-stubs',setup(bundle){
      bundle.onResolve({filter:/^(?:react-native|expo-localization)$/},({path})=>({path,namespace:'native-runtime-stubs'}));
      bundle.onLoad({filter:/.*/,namespace:'native-runtime-stubs'},({path})=>({contents:RUNTIME_STUBS[path]}));
    }}],
  });
  const loaded={exports:{} as typeof NativeHtmlModule};
  new Function('module','exports','require',result.outputFiles[0].text)(loaded,loaded.exports,require);
  buildArticleEditorNativeHtml=loaded.exports.buildArticleEditorNativeHtml;
});
const html=()=>buildArticleEditorNativeHtml({borderColor:'#ddd',codeBackgroundColor:'#eee',linkColor:'#123456',placeholder:JSON.stringify('Text'),initialContent:JSON.stringify('<p>Text</p>'),surfaceColor:'#fff',surfaceElevatedColor:'#fafafa',textColor:'#111',textSecondaryColor:'#555',variant:'default',sourceActivation:'heading-menu-fixture'});
for(const width of [320,390,430])test(`native heading options stay inside ${width}px wide short viewport`,async({page})=>{
  await page.setViewportSize({width,height:220});
  await page.setContent(html().replace('<head>','<head><script>window.ReactNativeWebView={postMessage:function(){}}</script>'));
  const label=page.locator('#toolbar .ql-picker.ql-header .ql-picker-label');await label.click();
  const options=page.locator('#toolbar .ql-picker.ql-header .ql-picker-options');await expect(options).toBeVisible();
  await expect.poll(async()=>{const rect=await options.boundingBox();return Boolean(rect&&rect.y>=0&&rect.x>=0&&rect.y+rect.height<=220&&rect.x+rect.width<=width);}).toBe(true);
  await options.locator('[data-value="2"]').click();
  await expect(options).not.toBeVisible();
});
