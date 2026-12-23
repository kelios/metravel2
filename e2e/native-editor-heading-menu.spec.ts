import {test,expect} from '@playwright/test';
import {buildArticleEditorNativeHtml} from '../components/article/articleEditorNativeHtml';
const html=()=>buildArticleEditorNativeHtml({borderColor:'#ddd',codeBackgroundColor:'#eee',linkColor:'#123456',placeholder:JSON.stringify('Text'),initialContent:JSON.stringify('<p>Text</p>'),surfaceColor:'#fff',surfaceElevatedColor:'#fafafa',textColor:'#111',textSecondaryColor:'#555',variant:'default'});
for(const width of [320,390,430])test(`native heading options stay inside ${width}px wide short viewport`,async({page})=>{
  await page.setViewportSize({width,height:220});
  await page.setContent(html().replace('<head>','<head><script>window.ReactNativeWebView={postMessage:function(){}}</script>'));
  const label=page.locator('#toolbar .ql-picker.ql-header .ql-picker-label');await label.click();
  const options=page.locator('#toolbar .ql-picker.ql-header .ql-picker-options');await expect(options).toBeVisible();
  await expect.poll(async()=>{const rect=await options.boundingBox();return Boolean(rect&&rect.y>=0&&rect.x>=0&&rect.y+rect.height<=220&&rect.x+rect.width<=width);}).toBe(true);
  await options.locator('[data-value="2"]').click();
  await expect(options).not.toBeVisible();
});
