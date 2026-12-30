// #2119: обвязка окна предпросмотра книги в браузере — панель «Печать» и скрипт,
// который ждёт картинки и шрифты перед `window.print()`. Только web: в приложениях
// документ уходит в системный диалог печати (`bookPrintChrome.native.ts`).
//
// Разметка и скрипт перенесены из `BookHtmlExportService` без изменений — книга на
// сайте обязана совпадать с эталоном побайтно (`bookGolden.test.ts`).
import { translate as i18nT } from '@/i18n'

export function addBookPrintChrome(html: string): string {
  // Если HTML уже дополнен тулбаром, не дублируем разметку и стили
  if (html.includes('print-toolbar no-print')) {
    return html;
  }

  let result = html;

  const toolbarHtml = `
<div class="print-toolbar no-print" style="position:sticky;top:0;z-index:50;width:100%;background:rgba(15,23,42,0.92);backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:rgb(229,231,235);padding:14px 28px;box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:20px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',system-ui,sans-serif;font-size:14px;border-bottom:1px solid rgba(255,255,255,0.08);">
  <div style="display:flex;flex-direction:column;gap:5px;max-width:70%;">
    <div style="display:flex;align-items:center;gap:8px;">
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="rgb(249,115,22)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
      <span>${i18nT('export:services.book.BookHtmlExportService.toolbar.instruction')}</span>
    </div>
    <div id="print-status" role="status" style="font-size:12px;color:rgba(229,231,235,0.6);padding-left:24px;">
      ${i18nT('export:services.book.BookHtmlExportService.toolbar.preparingImages')}
    </div>
  </div>
  <button id="print-btn" disabled aria-describedby="print-status" onclick="window.__metravelPrint && window.__metravelPrint()" style="background:rgb(249,115,22);border:none;border-radius:10px;color:rgb(255,255,255);padding:10px 20px;font-weight:600;cursor:progress;opacity:0.75;box-shadow:0 2px 8px rgba(249,115,22,0.3);font-size:14px;white-space:nowrap;transition:opacity 0.2s;" onmouseover="if(!this.disabled)this.style.opacity='0.9'" onmouseout="if(!this.disabled)this.style.opacity='1'">
    ${i18nT('export:services.book.BookHtmlExportService.toolbar.print')}
  </button>
</div>
`;

  const headIndex = result.indexOf('</head>');

  const toolbarStyles = `\n<style>\n  @media print {\n    .no-print { display: none !important; }\n    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }\n  }\n  img { content-visibility: auto; }\n</style>\n`;

  const preloadScript = `
<script>(function(){
  var PER_IMAGE_TIMEOUT = 30000;
  var GLOBAL_TIMEOUT = 120000;
  var MAX_RETRIES = 2;
  var PRINT_DELAY = 500;

  function setStatus(text){
    try {
      var el = document.getElementById('print-status');
      if (el) el.textContent = text;
    } catch (e) {}
  }

  function getImages(){
    try {
      return Array.prototype.slice.call(document.images || []);
    } catch (e) {
      return [];
    }
  }

  function loadSingleImage(img, timeoutMs){
    return new Promise(function(resolve){
      function done(ok){
        resolve({ ok: ok, src: (img && img.currentSrc) || (img && img.src) || '' });
      }
      if (img && img.complete && img.naturalWidth > 0) {
        done(true);
        return;
      }
      var settled = false;
      var timer;
      var onLoad = function(){
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        done(true);
      };
      var onError = function(){
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        done(false);
      };
      var cleanup = function(){
        try {
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
        } catch (e) {}
      };
      try {
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onError);
      } catch (e) {
        done(false);
        return;
      }
      timer = setTimeout(function(){
        if (settled) return;
        settled = true;
        cleanup();
        done(img.complete && img.naturalWidth > 0);
      }, timeoutMs);
    });
  }

  function retryImage(img){
    return new Promise(function(resolve){
      if (!img || !img.src) { resolve(false); return; }
      var origSrc = img.src;
      var settled = false;
      var timer;
      var onLoad = function(){
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(true);
      };
      var onError = function(){
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanup();
        resolve(false);
      };
      var cleanup = function(){
        try {
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
        } catch (e) {}
      };
      try {
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onError);
      } catch (e) {
        resolve(false);
        return;
      }
      timer = setTimeout(function(){
        if (settled) return;
        settled = true;
        cleanup();
        resolve(img.complete && img.naturalWidth > 0);
      }, PER_IMAGE_TIMEOUT);
      img.src = '';
      img.src = origSrc;
    });
  }

  function waitForImages(){
    var imgs = getImages();
    var total = imgs.length;
    if (!total) {
      return Promise.resolve({ total: 0, loaded: 0, failed: 0, failedUrls: [] });
    }
    var loaded = 0;
    var globalStart = Date.now();

    function updateProgress(){
      setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.loadingImages'))}.replace('{{value1}}', String(loaded)).replace('{{value2}}', String(total)));
    }
    updateProgress();

    var promises = imgs.map(function(img){
      return loadSingleImage(img, PER_IMAGE_TIMEOUT).then(function(r){
        if (r.ok) { loaded++; updateProgress(); }
        return r;
      });
    });

    return Promise.all(promises).then(function(firstPass){
      var failedItems = [];
      firstPass.forEach(function(r, i){
        if (!r.ok && r.src) failedItems.push({ img: imgs[i], src: r.src });
      });

      if (!failedItems.length || (Date.now() - globalStart) > GLOBAL_TIMEOUT) {
        return { total: total, loaded: loaded, failed: failedItems.length, failedUrls: failedItems.map(function(f){ return f.src; }) };
      }

      setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.imagesShort'))}.replace('{{value1}}', String(loaded)).replace('{{value2}}', String(total)).replace('{{value3}}', String(failedItems.length)));

      var retryRound = function(items, attempt){
        if (!items.length || attempt > MAX_RETRIES || (Date.now() - globalStart) > GLOBAL_TIMEOUT) {
          return Promise.resolve(items);
        }
        var retryPromises = items.map(function(item){
          return retryImage(item.img).then(function(ok){
            if (ok) { loaded++; setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.retry'))}.replace('{{value1}}', String(loaded)).replace('{{value2}}', String(total)).replace('{{value3}}', String(attempt)).replace('{{value4}}', String(MAX_RETRIES))); }
            return { item: item, ok: ok };
          });
        });
        return Promise.all(retryPromises).then(function(results){
          var stillFailed = [];
          results.forEach(function(r){
            if (!r.ok) stillFailed.push(r.item);
          });
          if (stillFailed.length && attempt < MAX_RETRIES && (Date.now() - globalStart) < GLOBAL_TIMEOUT) {
            return retryRound(stillFailed, attempt + 1);
          }
          return stillFailed;
        });
      };

      return retryRound(failedItems, 1).then(function(remaining){
        return { total: total, loaded: loaded, failed: remaining.length, failedUrls: remaining.map(function(f){ return f.src; }) };
      });
    });
  }

  window.__metravelPrint = function(){
    var btn = document.getElementById('print-btn');
    if (btn) {
      btn.disabled = true;
      btn.style.opacity = '0.75';
      btn.style.cursor = 'progress';
    }

    setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.loadingFontsAndImages'))});

    var FONTS_TIMEOUT = 8000;
    var fontsBase = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    var fontsReady = Promise.race([
      fontsBase,
      new Promise(function(resolve){ setTimeout(resolve, FONTS_TIMEOUT); })
    ]);
    return Promise.all([waitForImages(), fontsReady]).then(function(results){
      var res = results[0];
      setStatus((res.failed ? ${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.notLoaded'))}.replace('{{value1}}', String(res.loaded)).replace('{{value2}}', String(res.total)).replace('{{value3}}', String(res.failed)) : ${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.images'))}.replace('{{value1}}', String(res.loaded)).replace('{{value2}}', String(res.total))));
      if (res.failed && res.failedUrls && res.failedUrls.length) {
        try { console.warn('[print] failed images after retries', res.failedUrls.slice(0, 30)); } catch (e) {}
      }
      setTimeout(function(){
        try { window.print(); } finally {
          if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
          }
        }
      }, PRINT_DELAY);
    });
  };

  var readyPrintButton = document.getElementById('print-btn');
  if (readyPrintButton) {
    readyPrintButton.disabled = false;
    readyPrintButton.style.opacity = '1';
    readyPrintButton.style.cursor = 'pointer';
  }

  try {
    var imgs = getImages();
    var total = imgs.length;
    var complete = 0;
    for (var i=0;i<imgs.length;i++) {
      if (imgs[i].complete && imgs[i].naturalWidth) complete++;
    }
    setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.fontsLoading'))}.replace('{{value1}}', String(complete)).replace('{{value2}}', String(total)));
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function() {
        var updated = getImages();
        var done = 0;
        for (var j=0;j<updated.length;j++) { if (updated[j].complete && updated[j].naturalWidth) done++; }
        setStatus(${JSON.stringify(i18nT('export:services.book.BookHtmlExportService.progress.fontsReady'))}.replace('{{value1}}', String(done)).replace('{{value2}}', String(updated.length)));
      });
    }
  } catch (e) {}
})();</script>
`;

  if (headIndex !== -1) {
    result = result.slice(0, headIndex) + toolbarStyles + result.slice(headIndex);
  } else {
    result = toolbarStyles + result;
  }

  // Пересчитываем bodyIndex после вставки в head (старое значение стало невалидным)
  const actualBodyIndex = result.indexOf('<body');
  const bodyTagEnd = result.indexOf('>', actualBodyIndex >= 0 ? actualBodyIndex : 0);
  if (actualBodyIndex !== -1 && bodyTagEnd !== -1) {
    const insertPos = bodyTagEnd + 1;
    result = result.slice(0, insertPos) + toolbarHtml + result.slice(insertPos);
  } else {
    const headEnd = result.indexOf('</head>');
    const insertPos = headEnd === -1 ? 0 : headEnd + '</head>'.length;
    result = result.slice(0, insertPos) + toolbarHtml + result.slice(insertPos);
  }

  // A blocking stylesheet in <head> delays inline scripts and the HTML parser.
  // Publish the book body before waiting for its fonts; the print handler still
  // uses the same image/font readiness logic once the script executes.
  const bodyEnd = result.lastIndexOf('</body>');
  const htmlEnd = result.lastIndexOf('</html>');
  const scriptPosition = bodyEnd !== -1 ? bodyEnd : htmlEnd !== -1 ? htmlEnd : result.length;
  return result.slice(0, scriptPosition) + preloadScript + result.slice(scriptPosition);
}
