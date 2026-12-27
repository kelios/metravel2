/* global module */
// #4448: preserve the departure entry for native fragment clicks on the SSR
// description island, before StableContent installs its history handler.
// This factory is serialized into the shell; keep it self-contained.
function installArticleFragmentReturnShell(win) {
  var doc = win.document;
  var ownerSelector = '[data-testid="travel-details-scroll"]';
  var islandSelector = '[data-ssr-html-island="description"].travel-rich-text';
  if (!doc.querySelector(islandSelector)) return function () {};
  var lastHref = win.location.href;
  var lastAt = 0;
  var timer;
  var restored;
  var pendingAlignment;
  var observer;
  var readerEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  function cancel() {
    if (timer !== undefined) win.clearTimeout(timer);
    timer = undefined;
  }
  function cancelAlignment() {
    if (observer) observer.disconnect();
    observer = undefined;
    pendingAlignment = undefined;
  }
  function cancelReader() { cancel(); cancelAlignment(); }
  function parts(owner) { return Array.from(owner.querySelectorAll('.travel-rich-text')); }
  function links(part) { return Array.from(part.querySelectorAll('a[href^="#"]')); }
  function onClick(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    var anchor = event.target && event.target.closest && event.target.closest('a[href^="#"]');
    if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self')) return;
    var island = anchor.closest(islandSelector);
    var owner = island && island.closest(ownerSelector);
    if (!owner || anchor.href === win.location.href) return;
    var href = anchor.getAttribute('href');
    var id;
    try { id = decodeURIComponent(href.slice(1)); } catch (_) { void _; return; }
    var target = id && doc.getElementById(id);
    if (!target || !owner.contains(target)) return;
    var part = parts(owner).indexOf(island), link = links(island).indexOf(anchor);
    var top = anchor.getBoundingClientRect().top - owner.getBoundingClientRect().top;
    if (part < 0 || link < 0 || !Number.isFinite(top)) return;
    cancelReader(); restored = undefined;
    lastAt = Math.max(lastAt + 1, Date.now());
    var origin = win.location.href;
    lastHref = origin;
    var departure = { to: anchor.href, part: part, link: link, top: top, at: lastAt, early: true };
    var state = win.history.state;
    // Native fragment navigation creates its own entry; never push or cancel it.
    try {
      win.history.replaceState(Object.assign({}, state, { articleReturn: departure }), '');
    } catch (_) { void _; return; }
    // A native fragment can land on the island before its deferred replacement.
    // Realign the current target after that single swap (not ordinary direct hashes).
    // Reader input, traversal to another URL, or leaving this scroll owner cancels it.
    if (typeof win.MutationObserver === 'function') {
      pendingAlignment = departure.to;
      observer = new win.MutationObserver(function () {
        if (island.isConnected && win.location.href === origin) return;
        if (!pendingAlignment || win.location.href !== pendingAlignment || !owner.isConnected) { cancelAlignment(); return; }
        if (island.isConnected) return;
        observer.disconnect(); observer = undefined;
        var deadline = Date.now() + 900;
        function align() {
          timer = undefined;
          if (Date.now() >= deadline || pendingAlignment !== win.location.href) { cancelAlignment(); return; }
          var el = doc.getElementById(id);
          if (!el || !owner.contains(el) || !el.isConnected) { cancelAlignment(); return; }
          var margin = parseFloat(win.getComputedStyle(el).scrollMarginTop) || 0;
          var top = el.getBoundingClientRect().top - owner.getBoundingClientRect().top;
          if (Math.abs(top - margin) > 2) el.scrollIntoView({ block: 'start', behavior: 'instant' });
          timer = win.setTimeout(align, 70);
        }
        align();
      });
      observer.observe(owner, { childList: true, subtree: true });
    }
    // The hydration tap shield may cancel and replay a click. Roll back only our
    // exact unchanged marker when no navigation took place, not a later action.
    win.setTimeout(function () {
      if (event.defaultPrevented && win.location.href === origin &&
          win.history.state && win.history.state.articleReturn &&
          win.history.state.articleReturn.at === departure.at) {
        cancelAlignment();
        try { win.history.replaceState(state, ''); } catch (_) { void _; /* browser denied history write */ }
      }
    }, 0);
  }
  function onTraversal(event) {
    var current = win.location.href;
    var from = event.type === 'hashchange' ? event.oldURL : lastHref;
    if (event.type === 'hashchange' && event.newURL && event.newURL !== current) return;
    lastHref = current;
    if (pendingAlignment && current !== pendingAlignment) cancelAlignment();
    var saved = win.history.state && win.history.state.articleReturn;
    if (restored && restored.href === current && saved && restored.at === saved.at) return;
    cancel(); restored = undefined;
    if (!saved || saved.early !== true || saved.to !== from || !Number.isInteger(saved.part) || !Number.isInteger(saved.link) ||
        !Number.isFinite(saved.top) || !Number.isFinite(saved.at)) return;
    var owner = doc.querySelector(ownerSelector);
    if (!owner) return;
    restored = { href: current, at: saved.at };
    var deadline = Date.now() + 900;
    function restore() {
      timer = undefined;
      var marker = win.history.state && win.history.state.articleReturn;
      if (Date.now() >= deadline || win.location.href !== current || !marker || marker.at !== saved.at || !owner.isConnected) return;
      // The exact part can swap during browser traversal. Re-resolve the link by
      // the same part/index/href contract rather than holding a detached node.
      var part = parts(owner)[saved.part];
      var link = part && links(part)[saved.link];
      if (link && link.href === saved.to) {
        var delta = link.getBoundingClientRect().top - owner.getBoundingClientRect().top - saved.top;
        if (!Number.isFinite(delta)) return;
        if (Math.abs(delta) > 1) owner.scrollTop += delta;
      }
      timer = win.setTimeout(restore, 70);
    }
    restore();
  }
  win.__metravelEarlyArticleReturn = true;
  doc.addEventListener('click', onClick, true);
  win.addEventListener('hashchange', onTraversal);
  win.addEventListener('popstate', onTraversal);
  readerEvents.forEach(function (type) { win.addEventListener(type, cancelReader, { capture: true, passive: true }); });
  return function cleanup() {
    cancelReader();
    delete win.__metravelEarlyArticleReturn;
    doc.removeEventListener('click', onClick, true);
    win.removeEventListener('hashchange', onTraversal);
    win.removeEventListener('popstate', onTraversal);
    readerEvents.forEach(function (type) { win.removeEventListener(type, cancelReader, true); });
  };
}
function buildArticleFragmentReturnShellScript() {
  return '(' + installArticleFragmentReturnShell.toString() + ')(window);';
}
module.exports = { installArticleFragmentReturnShell, buildArticleFragmentReturnShellScript };
